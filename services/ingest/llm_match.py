#!/usr/bin/env python3
"""Shared LLM-provider plumbing: one `call_<provider>(prompt, system_prompt)`
per provider, retry/rate-limit handling and token-budget estimation. Nearly
every script here imports it (grep `from llm_match import`).

It used to also be the products/product_aliases matching pipeline; that was
retired 2026-09-19. Don't re-add matching here: build_gold_products.py is
the matcher now.

Keys (ANTHROPIC_API_KEY, GEMINI_API_KEY, OPENROUTER_API_KEY, ...) live in
.env; ask before adding one.
"""

import json
import os
import re
import time

import httpx
from dotenv import load_dotenv

load_dotenv()

MODEL = os.environ.get("LLM_MATCH_MODEL", "claude-haiku-4-5-20251001")
API_URL = "https://api.anthropic.com/v1/messages"
ANTHROPIC_VERSION = "2023-06-01"

# Each Gemini model has its own free daily quota on the same key. The 2.5
# models 404 for this key; gemini-3.1-flash-lite is the one that held up
# under full runs. List models with GET /v1beta/models before guessing.
GEMINI_MODEL = os.environ.get("LLM_MATCH_GEMINI_MODEL", "gemini-3.1-flash-lite")
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
# Optional fallbacks (comma-separated), tried in order when the model before
# them answers 503 or runs out of its daily quota; each has its own quota.
# Off unless set: run_gold_daily.sh sets it for multi-chain-merge only, so a
# silver run (gemini-3.5-flash-lite) never spends gold's model or the reverse.
GEMINI_FALLBACKS = [m.strip() for m in os.environ.get("LLM_MATCH_GEMINI_FALLBACKS", "").split(",") if m.strip()]
_gemini_spent: set[str] = set()  # models whose daily quota ran out this process
# free tier is ~15 requests/minute (see aistudio.google.com/apikey) — this
# is sync-loop pacing for that, not relevant to the Anthropic batch path
GEMINI_MIN_INTERVAL_SEC = 4.5

# OpenRouter: OpenAI-compatible gateway. ":free" models get 20 req/min and
# a daily cap (check GET /api/v1/key). Free models are often routed to a
# shared upstream pool and 429 (look at `limit_source`/`provider_name` in
# the error body), and they get withdrawn: this default's free variant was
# withdrawn 2026-09-25 and now 404s, so the provider fails until a new model
# is chosen. One good call proves nothing; verify a model on a sustained
# slice, and check DB row counts rather than a quiet run.
# free models come and go: glm-5.2:free was gone (404) by 2026-10-12
OPENROUTER_MODEL = os.environ.get("LLM_MATCH_OPENROUTER_MODEL", "nvidia/nemotron-3-super-120b-a12b:free")
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_MIN_INTERVAL_SEC = 3.5

# models that answer 400 "does not support structured-outputs" to
# response_format; everything else gets it
_OPENROUTER_NO_JSON_MODE = {"inclusionai/ling-3.0-flash-vl:free", "inclusionai/ling-3.0-flash-sante:free"}

# xAI Grok (paid key), OpenAI-compatible.
GROK_MODEL = os.environ.get("LLM_MATCH_GROK_MODEL", "grok-4-fast")
GROK_URL = "https://api.x.ai/v1/chat/completions"
GROK_MIN_INTERVAL_SEC = 0.0

# Groq (not xAI's Grok), OpenAI-compatible. Free tier: 200k tokens/day per
# model and 8k tokens per request (see GROQ_REQUEST_TOKEN_LIMIT). Model names
# from docs often aren't enabled for this key: check GET /openai/v1/models.
GROQ_MODEL = os.environ.get("LLM_MATCH_GROQ_MODEL", "openai/gpt-oss-120b")
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MIN_INTERVAL_SEC = 2.0

# Mistral, OpenAI-compatible. "mistral-large" isn't on this account; check
# GET /v1/models before changing the model.
MISTRAL_MODEL = os.environ.get("LLM_MATCH_MISTRAL_MODEL", "mistral-medium-latest")
MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions"
MISTRAL_MIN_INTERVAL_SEC = 1.0

# NVIDIA build.nvidia.com (NIM), OpenAI-compatible, free tier. gemma-4-31b-it
# was the only model there that answered the silver extract reliably
# (2026-10-20); the bigger ones timed out or came back empty. ~100 s per
# 15-row chunk, so the timeout is long.
NVIDIA_MODEL = os.environ.get("LLM_MATCH_NVIDIA_MODEL", "google/gemma-4-31b-it")
NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions"
NVIDIA_MIN_INTERVAL_SEC = 1.5

# Cloudflare Workers AI: per-account endpoint (needs CLOUDFLARE_ACCOUNT_ID)
# and an OpenAI-shaped answer nested in body["result"]. The free tier bills in
# "neurons"; qwen3-30b beat the cheaper granite-4.0-h-micro, which corrupted
# Cyrillic and invented packaging. Quota and correctness don't move together:
# compare head to head before switching. Don't use it for categories.
WORKERS_AI_MODEL = os.environ.get("LLM_MATCH_WORKERS_AI_MODEL", "@cf/qwen/qwen3-30b-a3b-fp8")
WORKERS_AI_MIN_INTERVAL_SEC = 1.0


def _require_api_key() -> str:
    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if not api_key:
        raise SystemExit(
            "ANTHROPIC_API_KEY is not set — add it to .env before calling "
            "llm_match.call_llm()"
        )
    return api_key


def _headers(api_key: str) -> dict:
    return {"x-api-key": api_key, "anthropic-version": ANTHROPIC_VERSION, "content-type": "application/json"}


def _estimate_max_tokens(prompt: str) -> int:
    """Output-token ceiling from prompt length: 3x the character count,
    between 8192 and 32768. Cyrillic is ~1.6 chars/token, and a clustering
    answer can echo every input string twice, so output can exceed input.
    Cost follows tokens actually generated, so a generous ceiling is free.
    Raising the 8192 floor made a reasoning model (nemotron-3-ultra) hang
    past its timeout instead of truncating; don't raise it without a live
    test."""
    return min(32768, max(8192, int(len(prompt) * 3)))


def _message_params(prompt: str, system_prompt: str) -> dict:
    return {
        "model": MODEL,
        "max_tokens": _estimate_max_tokens(prompt),
        "system": system_prompt,
        "messages": [{"role": "user", "content": prompt}],
    }


def _embedded_error_code(resp: httpx.Response) -> int | None:
    """OpenRouter sometimes returns an upstream 429 as HTTP 200 with
    {"error": {"code": 429}} in the body; this finds it."""
    if resp.status_code != 200:
        return None
    try:
        body = resp.json()
    except ValueError:
        return None
    if isinstance(body, dict) and isinstance(body.get("error"), dict):
        return body["error"].get("code")
    return None


class DailyQuotaExhausted(RuntimeError):
    """A 429 for a per-day quota: no retry helps until the provider's reset
    (Gemini's free tier resets at midnight Pacific, 09:00 in Skopje).
    Raised on the first one, so a run stops in one request instead of
    backing off on every remaining chunk. Callers that loop over requests
    stop on it; "429" is in the message, so build_gold_products' own
    quota check still matches it."""


# Gemini: "Generate content requests per day limit exceeded" and quotaId
# "GenerateRequestsPerDayPerProjectPerModel-FreeTier"; Groq: "tokens per
# day (TPD)"; OpenRouter: "free-models-per-day"
_PER_DAY = re.compile(r"per[\s_-]?day", re.I)


def _is_daily_quota(resp: httpx.Response) -> bool:
    if resp.status_code != 429 and _embedded_error_code(resp) != 429:
        return False
    return bool(_PER_DAY.search(resp.text))


def _post_with_retry(url: str, attempts: int = 5, **kwargs) -> httpx.Response:
    """Retry 429 (real or embedded), 5xx and transport errors with
    backoff, so one flaky call doesn't lose a batch. A per-day 429 raises
    DailyQuotaExhausted at once. With fallbacks to go to, call_gemini passes
    attempts=1: a busy model is skipped instead of waited on."""
    for attempt in range(attempts):
        try:
            resp = httpx.post(url, **kwargs)
        except httpx.TransportError as e:
            wait = 2**attempt * 2
            print(f"  {e.__class__.__name__}, retrying in {wait}s...")
            time.sleep(wait)
            continue
        if resp.status_code in (500, 502, 503, 504):
            wait = 2**attempt * 5
            print(f"  server error {resp.status_code}, retrying in {wait}s...")
            time.sleep(wait)
            continue
        if resp.status_code != 429 and _embedded_error_code(resp) != 429:
            resp.raise_for_status()
            return resp
        if _is_daily_quota(resp):
            raise DailyQuotaExhausted(f"429 daily quota exhausted: {resp.text[:300]}")
        wait = 2**attempt * 2
        print(f"  rate limited, retrying in {wait}s...")
        time.sleep(wait)
    resp = httpx.post(url, **kwargs)
    if _is_daily_quota(resp):
        raise DailyQuotaExhausted(f"429 daily quota exhausted: {resp.text[:300]}")
    resp.raise_for_status()
    return resp


def call_llm(prompt: str, system_prompt: str) -> str:
    resp = _post_with_retry(
        API_URL,
        headers=_headers(_require_api_key()),
        json=_message_params(prompt, system_prompt),
        timeout=60,
    )
    return resp.json()["content"][0]["text"]


def _gemini_max_tokens(prompt: str, model: str = GEMINI_MODEL) -> int:
    """Non-lite Gemini models spend thinking tokens out of
    maxOutputTokens, so they get 16k extra on top of the answer estimate."""
    extra = 0 if "lite" in model else 16384
    return min(_estimate_max_tokens(prompt) + extra, 65536)


def _require_gemini_key() -> str:
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise SystemExit(
            "GEMINI_API_KEY is not set — add it to .env (free key at "
            "aistudio.google.com/apikey) before running with --provider gemini"
        )
    return api_key


_last_gemini_call = 0.0


def _gemini_request(model: str, prompt: str, system_prompt: str, attempts: int) -> dict:
    resp = _post_with_retry(
        GEMINI_URL.format(model=model),
        attempts=attempts,
        headers={"x-goog-api-key": _require_gemini_key()},  # header, not ?key= — the URL (and its key) is printed in every HTTP error
        json={
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "maxOutputTokens": _gemini_max_tokens(prompt, model),
            },
        },
        timeout=180,
    )
    return resp.json()


def call_gemini(prompt: str, system_prompt: str) -> str:
    global _last_gemini_call
    wait = GEMINI_MIN_INTERVAL_SEC - (time.monotonic() - _last_gemini_call)
    if wait > 0:
        time.sleep(wait)

    models = [m for m in [GEMINI_MODEL, *GEMINI_FALLBACKS] if m not in _gemini_spent]
    if not models:
        raise DailyQuotaExhausted("every Gemini model's daily quota is spent")
    body, model = None, models[0]
    for i, model in enumerate(models):
        last = i == len(models) - 1
        try:
            # a busy model gets one quick retry, then the next one; the last
            # model waits out 503s the usual way
            body = _gemini_request(model, prompt, system_prompt, attempts=5 if last else 1)
            break
        except DailyQuotaExhausted:
            _gemini_spent.add(model)
            print(f"  {model}: daily quota spent" + ("" if last else f", trying {models[i + 1]}"))
            if last:
                raise
        except httpx.HTTPStatusError as e:
            if last or e.response.status_code not in (500, 502, 503, 504):
                raise
            print(f"  {model}: {e.response.status_code}, trying {models[i + 1]}")
    _last_gemini_call = time.monotonic()
    if model != GEMINI_MODEL:
        print(f"  answered by {model}")
    candidate = body["candidates"][0]
    finish_reason = candidate.get("finishReason")
    if finish_reason and finish_reason != "STOP":
        usage = body.get("usageMetadata", {})
        print(
            f"  [diagnostic] finishReason={finish_reason} "
            f"promptTokens={usage.get('promptTokenCount')} "
            f"outputTokens={usage.get('candidatesTokenCount')} "
            f"thoughtsTokens={usage.get('thoughtsTokenCount')} "
            f"maxOutputTokens={_gemini_max_tokens(prompt, model)}"
        )
    return candidate["content"]["parts"][0]["text"]


def _require_openrouter_key() -> str:
    api_key = os.environ.get("OPENROUTER_API_KEY")
    if not api_key:
        raise SystemExit(
            "OPENROUTER_API_KEY is not set — add it to .env (create a key at "
            "openrouter.ai/keys) before running with --provider openrouter"
        )
    return api_key


_last_openrouter_call = 0.0

# input + output limit of the default model; re-check if the model changes
OPENROUTER_CONTEXT_WINDOW = 32768


def _openrouter_max_tokens(prompt: str, system_prompt: str) -> int:
    # same approach as _workers_ai_max_tokens()
    estimated_input_tokens = int((len(prompt) + len(system_prompt)) / 1.4)
    headroom = OPENROUTER_CONTEXT_WINDOW - estimated_input_tokens - 1000
    return max(1024, min(16384, headroom))


def call_openrouter(prompt: str, system_prompt: str) -> str:
    global _last_openrouter_call
    wait = OPENROUTER_MIN_INTERVAL_SEC - (time.monotonic() - _last_openrouter_call)
    if wait > 0:
        time.sleep(wait)

    body_json = {
        "model": OPENROUTER_MODEL,
        "max_tokens": _openrouter_max_tokens(prompt, system_prompt),
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": prompt},
        ],
    }
    if OPENROUTER_MODEL not in _OPENROUTER_NO_JSON_MODE:
        body_json["response_format"] = {"type": "json_object"}

    resp = _post_with_retry(
        OPENROUTER_URL,
        headers={
            "Authorization": f"Bearer {_require_openrouter_key()}",
            "Content-Type": "application/json",
        },
        json=body_json,
        timeout=90,
    )
    _last_openrouter_call = time.monotonic()
    body = resp.json()
    if "choices" not in body:
        print(f"  [diagnostic] no 'choices' in response body: {json.dumps(body)[:500]}")
    choice = body["choices"][0]
    finish_reason = choice.get("finish_reason")
    if finish_reason and finish_reason != "stop":
        usage = body.get("usage", {})
        print(
            f"  [diagnostic] finish_reason={finish_reason} "
            f"prompt_tokens={usage.get('prompt_tokens')} "
            f"completion_tokens={usage.get('completion_tokens')} "
            f"max_tokens={_openrouter_max_tokens(prompt, system_prompt)}"
        )
    return choice["message"]["content"]


def _require_grok_key() -> str:
    api_key = os.environ.get("GROK_API_KEY")
    if not api_key:
        raise SystemExit(
            "GROK_API_KEY is not set — add it to .env (create a key at "
            "console.x.ai/team/default/api-keys) before running with --provider grok"
        )
    return api_key


_last_grok_call = 0.0


def call_grok(prompt: str, system_prompt: str) -> str:
    global _last_grok_call
    wait = GROK_MIN_INTERVAL_SEC - (time.monotonic() - _last_grok_call)
    if wait > 0:
        time.sleep(wait)

    resp = _post_with_retry(
        GROK_URL,
        headers={
            "Authorization": f"Bearer {_require_grok_key()}",
            "Content-Type": "application/json",
        },
        json={
            "model": GROK_MODEL,
            "max_tokens": _estimate_max_tokens(prompt),
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        },
        timeout=90,
    )
    _last_grok_call = time.monotonic()
    body = resp.json()
    if "choices" not in body:
        print(f"  [diagnostic] no 'choices' in response body: {json.dumps(body)[:500]}")
    choice = body["choices"][0]
    finish_reason = choice.get("finish_reason")
    if finish_reason and finish_reason != "stop":
        usage = body.get("usage", {})
        print(
            f"  [diagnostic] finish_reason={finish_reason} "
            f"prompt_tokens={usage.get('prompt_tokens')} "
            f"completion_tokens={usage.get('completion_tokens')} "
            f"max_tokens={_estimate_max_tokens(prompt)}"
        )
    return choice["message"]["content"]


def _require_groq_key() -> str:
    api_key = os.environ.get("GROQ_API_KEY")
    if not api_key:
        raise SystemExit(
            "GROQ_API_KEY is not set — add it to .env (create a key at "
            "console.groq.com/keys) before running with --provider groq"
        )
    return api_key


_last_groq_call = 0.0


# Groq caps one request at 8,000 tokens (input + max_tokens) and answers
# 413, which retrying never fixes. max_tokens is fitted under the cap, and
# categorize.py packs stage B smaller via `stage_b_max_chars`.
GROQ_REQUEST_TOKEN_LIMIT = 8000


def _groq_max_tokens(prompt: str, system_prompt: str) -> int:
    estimated_input_tokens = int((len(prompt) + len(system_prompt)) / 1.4)
    headroom = GROQ_REQUEST_TOKEN_LIMIT - estimated_input_tokens - 200
    return max(1024, min(_estimate_max_tokens(prompt), headroom))


def call_groq(prompt: str, system_prompt: str) -> str:
    global _last_groq_call
    wait = GROQ_MIN_INTERVAL_SEC - (time.monotonic() - _last_groq_call)
    if wait > 0:
        time.sleep(wait)

    resp = _post_with_retry(
        GROQ_URL,
        headers={
            "Authorization": f"Bearer {_require_groq_key()}",
            "Content-Type": "application/json",
        },
        json={
            "model": GROQ_MODEL,
            "max_tokens": _groq_max_tokens(prompt, system_prompt),
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        },
        timeout=90,
    )
    _last_groq_call = time.monotonic()
    body = resp.json()
    if "choices" not in body:
        print(f"  [diagnostic] no 'choices' in response body: {json.dumps(body)[:500]}")
    choice = body["choices"][0]
    finish_reason = choice.get("finish_reason")
    if finish_reason and finish_reason != "stop":
        usage = body.get("usage", {})
        print(
            f"  [diagnostic] finish_reason={finish_reason} "
            f"prompt_tokens={usage.get('prompt_tokens')} "
            f"completion_tokens={usage.get('completion_tokens')} "
            f"max_tokens={_groq_max_tokens(prompt, system_prompt)}"
        )
    return choice["message"]["content"]


call_groq.stage_b_max_chars = 4000  # see GROQ_REQUEST_TOKEN_LIMIT


def _require_mistral_key() -> str:
    api_key = os.environ.get("MISTRAL_API_KEY")
    if not api_key:
        raise SystemExit(
            "MISTRAL_API_KEY is not set — add it to .env (create a key at "
            "console.mistral.ai/api-keys) before running with --provider mistral"
        )
    return api_key


_last_mistral_call = 0.0


def call_mistral(prompt: str, system_prompt: str) -> str:
    global _last_mistral_call
    wait = MISTRAL_MIN_INTERVAL_SEC - (time.monotonic() - _last_mistral_call)
    if wait > 0:
        time.sleep(wait)

    resp = _post_with_retry(
        MISTRAL_URL,
        headers={
            "Authorization": f"Bearer {_require_mistral_key()}",
            "Content-Type": "application/json",
        },
        json={
            "model": MISTRAL_MODEL,
            "max_tokens": _estimate_max_tokens(prompt),
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        },
        timeout=90,
    )
    _last_mistral_call = time.monotonic()
    body = resp.json()
    if "choices" not in body:
        print(f"  [diagnostic] no 'choices' in response body: {json.dumps(body)[:500]}")
    choice = body["choices"][0]
    finish_reason = choice.get("finish_reason")
    if finish_reason and finish_reason != "stop":
        usage = body.get("usage", {})
        print(
            f"  [diagnostic] finish_reason={finish_reason} "
            f"prompt_tokens={usage.get('prompt_tokens')} "
            f"completion_tokens={usage.get('completion_tokens')} "
            f"max_tokens={_estimate_max_tokens(prompt)}"
        )
    return choice["message"]["content"]


def _require_nvidia_key() -> str:
    api_key = os.environ.get("NVIDIA_API_KEY")
    if not api_key:
        raise SystemExit(
            "NVIDIA_API_KEY is not set — add it to .env (create a key at "
            "build.nvidia.com) before running with --provider nvidia"
        )
    return api_key


_last_nvidia_call = 0.0


def call_nvidia(prompt: str, system_prompt: str) -> str:
    global _last_nvidia_call
    wait = NVIDIA_MIN_INTERVAL_SEC - (time.monotonic() - _last_nvidia_call)
    if wait > 0:
        time.sleep(wait)

    resp = _post_with_retry(
        NVIDIA_URL,
        headers={
            "Authorization": f"Bearer {_require_nvidia_key()}",
            "Content-Type": "application/json",
        },
        json={
            "model": NVIDIA_MODEL,
            "max_tokens": _estimate_max_tokens(prompt),
            "temperature": 0,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        },
        timeout=300,
    )
    _last_nvidia_call = time.monotonic()
    body = resp.json()
    if "choices" not in body:
        print(f"  [diagnostic] no 'choices' in response body: {json.dumps(body)[:500]}")
    choice = body["choices"][0]
    finish_reason = choice.get("finish_reason")
    if finish_reason and finish_reason != "stop":
        print(f"  [diagnostic] finish_reason={finish_reason} max_tokens={_estimate_max_tokens(prompt)}")
    return choice["message"]["content"]


def _require_workers_ai_credentials() -> tuple[str, str]:
    api_key = os.environ.get("WORKERS_AI_CLOUDFLARE_API_KEY")
    account_id = os.environ.get("CLOUDFLARE_ACCOUNT_ID")
    if not api_key or not account_id:
        raise SystemExit(
            "WORKERS_AI_CLOUDFLARE_API_KEY and/or CLOUDFLARE_ACCOUNT_ID are not "
            "set — add both to .env before running with --provider workers_ai"
        )
    return api_key, account_id


_last_workers_ai_call = 0.0

# input + output limit; the shared _estimate_max_tokens() doesn't know it
WORKERS_AI_CONTEXT_WINDOW = 32768


def _workers_ai_max_tokens(prompt: str, system_prompt: str) -> int:
    # ~1.4 chars/token errs toward a bigger input estimate
    estimated_input_tokens = int((len(prompt) + len(system_prompt)) / 1.4)
    headroom = WORKERS_AI_CONTEXT_WINDOW - estimated_input_tokens - 1000  # safety margin
    # Capped at 16384, not the full headroom: it's a reasoning model, and a
    # bigger ceiling risks a hang instead of a fast truncation. 8192 truncated
    # most 100-item answers.
    return max(1024, min(16384, headroom))


def call_workers_ai(prompt: str, system_prompt: str) -> str:
    global _last_workers_ai_call
    wait = WORKERS_AI_MIN_INTERVAL_SEC - (time.monotonic() - _last_workers_ai_call)
    if wait > 0:
        time.sleep(wait)

    api_key, account_id = _require_workers_ai_credentials()
    resp = _post_with_retry(
        f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{WORKERS_AI_MODEL}",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        json={
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
            "max_tokens": _workers_ai_max_tokens(prompt, system_prompt),
        },
        timeout=90,
    )
    _last_workers_ai_call = time.monotonic()
    body = resp.json()
    # OpenAI-shaped answer inside Cloudflare's {result, success, ...} envelope
    try:
        choice = body["result"]["choices"][0]
    except (KeyError, IndexError):
        print(f"  [diagnostic] Workers AI response missing result/choices: {json.dumps(body)[:500]}")
        raise
    finish_reason = choice.get("finish_reason")
    if finish_reason and finish_reason != "stop":
        usage = body["result"].get("usage", {})
        print(
            f"  [diagnostic] finish_reason={finish_reason} "
            f"prompt_tokens={usage.get('prompt_tokens')} "
            f"completion_tokens={usage.get('completion_tokens')} "
            f"max_tokens={_workers_ai_max_tokens(prompt, system_prompt)}"
        )
    return choice["message"]["content"]


WORKERS_AI_EMBED_MODEL = os.environ.get("LLM_MATCH_WORKERS_AI_EMBED_MODEL", "@cf/baai/bge-m3")


def embed_workers_ai(texts: list[str]) -> list[list[float]]:
    """One vector per text from a Workers AI embedding model (free tier,
    multilingual bge-m3 by default)."""
    api_key, account_id = _require_workers_ai_credentials()
    resp = _post_with_retry(
        f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{WORKERS_AI_EMBED_MODEL}",
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        json={"text": texts},
        timeout=60,
    )
    return resp.json()["result"]["data"]


_PROVIDERS = {
    "anthropic": call_llm,
    "gemini": call_gemini,
    "openrouter": call_openrouter,
    "grok": call_grok,
    "groq": call_groq,
    "mistral": call_mistral,
    "nvidia": call_nvidia,
    "workers_ai": call_workers_ai,
}

# the concrete model behind each --provider, as resolved for THIS process
# (env overrides like LLM_MATCH_OPENROUTER_MODEL included) — recorded as
# created_by_model/updated_by_model by db.connect(provider)
PROVIDER_MODELS = {
    "anthropic": MODEL,
    "gemini": GEMINI_MODEL,
    "openrouter": OPENROUTER_MODEL,
    "grok": GROK_MODEL,
    "groq": GROQ_MODEL,
    "mistral": MISTRAL_MODEL,
    "nvidia": NVIDIA_MODEL,
    "workers_ai": WORKERS_AI_MODEL,
}


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]
