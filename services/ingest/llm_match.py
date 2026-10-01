#!/usr/bin/env python3
"""Shared LLM-provider plumbing (Anthropic/Gemini/OpenRouter HTTP calls,
retry/rate-limit handling, token-budget estimation) — imported by nearly
every other script in this directory (build_silver_products.py,
build_gold_products.py, categorize.py, audit_categories.py, audit_brands.py,
generate_category_suggestions.py, generate_brand_descriptions.py,
populate_brand_web_presence.py, and others — grep `from llm_match import`
for the current list).

**This file used to also BE the actual products/product_aliases LLM
matching pipeline** (block-building, prompt construction, cluster
parsing, the sync/consolidate/cross-chain-merge/backfill-en/backfill-brand
CLI subcommands) — that whole pipeline was retired 2026-09-19 alongside the
`products`/`product_aliases` tables themselves, superseded by the
silver_products -> gold_products medallion pipeline (see
build_silver_products.py/build_gold_products.py and
services/ingest/CLAUDE.md's "products/productAliases retired" note). Only
the provider plumbing below survived the cut, since it was always generic
(no products-table dependency) and other current scripts depend on it.
Don't re-add a matching pipeline here — build_gold_products.py's
cross-chain-merge is the current equivalent, and find_exact_duplicates.py/
find_fuzzy_duplicates.py are the current merge-candidate detectors.

Needs ANTHROPIC_API_KEY and/or GEMINI_API_KEY and/or OPENROUTER_API_KEY in
.env depending on which provider a calling script picks — ask before adding
any, same as any other credential.
"""

import json
import os
import time

import httpx
from dotenv import load_dotenv

load_dotenv()

MODEL = os.environ.get("LLM_MATCH_MODEL", "claude-haiku-4-5-20251001")
API_URL = "https://api.anthropic.com/v1/messages"
ANTHROPIC_VERSION = "2023-06-01"

# "gemini-flash-latest" (tried first) returned 503s then a non-recovering
# wall of 429s across ~10 real minutes — turned out to be an old alias;
# "gemini-2.5-flash-lite" (tried second) 404s outright: Google's own error
# body says it's "no longer available to new users," and names this one as
# the replacement. Verified live with a direct curl call before wiring it
# in, given two wrong guesses already — see the ListModels response
# (GET /v1beta/models) for the authoritative list if this goes stale again.
# 2026-09-29: gemini-3.5-flash-lite hit free-tier 429s after a few hundred
# calls; gemini-3.1-flash-lite ran the full re-brand re-run cleanly (see
# services/ingest/CLAUDE.md, "Gemini re-brand results").
GEMINI_MODEL = os.environ.get("LLM_MATCH_GEMINI_MODEL", "gemini-3.1-flash-lite")
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
# free tier is ~15 requests/minute (see aistudio.google.com/apikey) — this
# is sync-loop pacing for that, not relevant to the Anthropic batch path
GEMINI_MIN_INTERVAL_SEC = 4.5

# unified gateway (OpenAI-compatible) in front of many providers' models —
# added 2026-08-31 for prototyping: its free (":free"-suffixed) models get
# 20 requests/minute regardless of account credit, and 1,000/day once
# $10+ in credits has ever been purchased (50/day below that) — see
# openrouter.ai/docs/api-reference/limits.
#
# That platform-level cap is necessary but NOT sufficient, though —
# verified live 2026-08-31: "google/gemma-4-31b-it:free" (tried first) and
# "z-ai/glm-5.2:free" (tried second) both 429'd immediately with
# limit_source="upstream_provider_shared_pool" — OpenRouter routes a free
# model to whatever upstream actually hosts it for free (Google AI Studio
# for the Gemma one), and THAT upstream's own shared free-tier pool is what
# throttled, same class of contention as calling Gemini directly. Not every
# ":free" model on OpenRouter meaningfully routes around Gemini's problem;
# check a model's error body's `limit_source`/`provider_name` before
# trusting it fixes anything.
#
# **"minimax/minimax-m3:free" was deprecated by OpenRouter (2026-09-07),
# then "nvidia/nemotron-3-ultra-550b-a55b:free" verified live 2026-09-19
# and rejected** — it's a reasoning model that burns its entire max_tokens
# floor on hidden chain-of-thought before emitting the closing JSON
# (finish_reason="length" even on an 11-product/1128-prompt-token request),
# and NVIDIA's backend returns bare 503 "Service temporarily overloaded"
# under real load. Raising _estimate_max_tokens' floor to compensate made
# it hang past a 75s timeout instead — see that function's own docstring.
# Surveyed the account's live /models list again the same day (22 free
# models) and hard-timeout-tested 6 candidates: qwen/qwen3.8-27b,
# z-ai/glm-5.2 both 429 on OpenRouter's own shared-pool congestion;
# nvidia/nemotron-3.5-lightning, nvidia/nemotron-3-super-120b-a12b both
# hung indefinitely (killed via an OS-level `timeout` wrapper — a real
# stuck socket read, not httpx timeout= misreporting).
# "inclusionai/ling-3.0-flash-vl:free" was the original default here — it
# worked well (see git history for the original verification notes) until
# OpenRouter discontinued it from the free tier entirely, found live
# 2026-09-23: every call started 404ing with "This model is unavailable
# for free. The paid version is available now - use this slug instead:
# inclusionai/ling-3.0-flash-vl". Free-tier model availability on
# OpenRouter isn't stable long-term — check this default still resolves
# before assuming it does, the same "verify before trusting" discipline
# this file already applies to everything else.
#
# Replaced 2026-09-24 with "z-ai/glm-5.2:free" after testing ~10 live
# candidates from OpenRouter's then-current free-model list — but this
# pick did NOT hold up: a first isolated call succeeded, but a real
# sharded backfill run immediately hit sustained 429s ("z-ai/glm-5.2:free
# is temporarily rate-limited upstream", provider_name "Decart",
# limit_source "upstream_provider_shared_pool") on every single chunk,
# confirmed by 3 repeated direct retries all returning the identical 429.
# This is the SAME upstream-contention class this file's own 2026-08-31
# note already found glm-5.2 hitting once before — the one earlier
# success was luck, not a real signal it had become reliable. No
# currently-tested free OpenRouter model has proven reliable under
# sustained load as of this writing (nex-agi/nex-n2.5-mini:free has a
# separate, structural runaway-reasoning problem — see the 2026-09-24
# entry in services/ingest/CLAUDE.md's own history for the full list of
# what's been tried and rejected). Kept as the default anyway since it's
# strictly better than the previous default (a permanently-404ing
# discontinued model) and at least sometimes works — but do NOT trust
# an OpenRouter shard's silence as evidence it's actually classifying
# anything; check real DB row counts, the same discipline this file
# already applies to every other provider's claims.
#
# 2026-09-25 evening: the free glm-5.2 variant was WITHDRAWN — every call
# now 404s with "This model is unavailable for free. The paid version is
# available now - use this slug instead: z-ai/glm-5.2". It had classified
# ~1,400 silver categories that day (~35/40 correct on spot-checks) before
# it went. Left as the default deliberately (user decision: finish the
# category backfill on Gemini, no model switch now) — so the OpenRouter
# provider is effectively dead until a replacement free model is tested
# (candidates then: qwen/qwen3.8-27b:free, google/gemma-4-31b-it:free —
# neither spot-checked yet) or the paid slug is chosen.
OPENROUTER_MODEL = os.environ.get("LLM_MATCH_OPENROUTER_MODEL", "z-ai/glm-5.2:free")
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_MIN_INTERVAL_SEC = 3.5

# Models confirmed (live, 2026-09-19) to reject response_format entirely
# rather than just ignoring it — a 400 "does not support feature:
# structured-outputs", not a degraded-quality warning. Every other model
# tried this file (minimax-m3, the nemotron family) accepted it fine, so
# this defaults to sending it and only omits it for a named exception,
# rather than the other way around.
_OPENROUTER_NO_JSON_MODE = {"inclusionai/ling-3.0-flash-vl:free", "inclusionai/ling-3.0-flash-sante:free"}

# xAI's Grok, added 2026-09-19 at the user's own request (a real paid key,
# not a free tier this file has had to work around quota/congestion for
# the way Gemini/OpenRouter needed above) — OpenAI-compatible
# chat-completions shape, see console.x.ai/team/default/api-keys.
GROK_MODEL = os.environ.get("LLM_MATCH_GROK_MODEL", "grok-4-fast")
GROK_URL = "https://api.x.ai/v1/chat/completions"
GROK_MIN_INTERVAL_SEC = 0.0

# Groq (the fast-inference company — distinct from xAI's Grok above,
# easy to confuse by name only, both added 2026-09-19), also
# OpenAI-compatible chat-completions. Real free-tier rate limits are
# generous per-minute but see console.groq.com/settings/limits for the
# account's actual current numbers before assuming this scales unattended
# the way call_grok's paid key does.
#
# **"llama-3.3-70b-versatile" (the obvious/commonly-documented choice)
# 404s on this account, found live 2026-09-19** — a real GET
# /openai/v1/models call against this account's own live list confirmed
# it's simply not present (Groq's actual current lineup here: openai/
# gpt-oss-120b, openai/gpt-oss-20b, qwen/qwen3.8-27b, groq/compound(-mini),
# allam-2-7b, plus audio/prompt-guard models not relevant here) — verify
# against that endpoint again if this 404s in the future, don't assume a
# model name from documentation/memory is actually enabled for this key.
# openai/gpt-oss-120b picked as the largest, most capable real option for
# this file's structured-JSON extraction/classification/clustering tasks.
GROQ_MODEL = os.environ.get("LLM_MATCH_GROQ_MODEL", "openai/gpt-oss-120b")
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MIN_INTERVAL_SEC = 2.0

# Mistral, added 2026-09-19 — same OpenAI-compatible chat-completions
# shape as Groq/Grok above. Model picked from a real live GET
# /v1/models call against this account (same "verify, don't guess"
# discipline the Groq model-name 404 above already required) —
# mistral-medium-latest is Mistral's own flagship general chat model on
# the account's real list; "mistral-large" is NOT on it (renamed/retired
# on this account's current lineup, apparently — don't assume it exists
# without checking).
MISTRAL_MODEL = os.environ.get("LLM_MATCH_MISTRAL_MODEL", "mistral-medium-latest")
MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions"
MISTRAL_MIN_INTERVAL_SEC = 1.0

# Cloudflare Workers AI, added 2026-09-19 — a genuinely different API
# shape from every other provider here: per-ACCOUNT endpoint (not just
# per-key — needs CLOUDFLARE_ACCOUNT_ID too), and its response is
# {"result": {"choices": [...]}, "success": true} — an OpenAI-shaped
# chat-completion nested one level deeper inside Cloudflare's own
# envelope, not a flat choices[0] the way every other provider here is.
#
# **Model choice, real live comparison 2026-09-19**: the account's free
# tier bills per-request in "neurons," and different models cost wildly
# different amounts — the user's own pasted table showed the original
# default, @cf/openai/gpt-oss-120b, isn't even cheap enough to list a
# calls/day figure (implying a very low one), while smaller models get
# 500-1,850 calls/day. Tried the cheapest real option
# (@cf/ibm-granite/granite-4.0-h-micro, ~1,850 calls/day) head to head
# against @cf/qwen/qwen3-30b-a3b-fp8 (~620 calls/day) on this file's real
# extraction task — granite-4.0-h-micro had TWO real quality problems in
# one small 5-item test: a Cyrillic transcription error (input "ЈАКОБС"
# came back as "ЯКОБС," a different, wrong character — real data
# corruption risk for the brands table, not just a stylistic issue) and
# hallucinated packaging types (invented "tetra"/"plastic"/"glass" for
# items whose raw text never mentioned packaging at all — the prompt
# never asked it to guess). qwen3-30b-a3b-fp8 produced clean, correct
# output matching known-good extractions from other providers on the same
# input. Picked qwen3-30b-a3b-fp8: real quota improvement over
# gpt-oss-120b without the granite model's correctness regression — don't
# switch to a cheaper/higher-quota model here without the same head-to-head
# check, this file has already shown quota and correctness don't move
# together.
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
    """A fixed 4096 was fine when every request was one small block, but
    broke badly once multi-block requests became the norm. Real, verified
    findings replaced wrong guesses here:
    - Cyrillic tokenizes far denser than assumed: a real 8,103-character
      prompt measured at 5,144 tokens (~1.58 chars/token, not the ~2.5-3
      guessed earlier) — a first char-based formula (len(prompt)//3, capped
      at 8192) underestimated badly and every request truncated mid-JSON
      (unparseable, not just incomplete — `finishReason: MAX_TOKENS`).
    - Output is NOT reliably ~1:1 with input tokens — that held for one
      measured multi-block group (5,144 in -> 5,018 out) but broke for
      single un-grouped blocks of short, low-consolidation raw strings
      (confirmed live 2026-08-30: promptTokens=4817 still hit
      finishReason=MAX_TOKENS at outputTokens=8613, an 8617 cap — ratio
      >1.79, not ~1). Root cause: when a cluster doesn't merge anything
      (common for short strings — egg dyes, socks, sponges, each its own
      SKU), a clustering response echoes the raw string back TWICE — once
      as a canonical name, once inside a members list — before any JSON
      punctuation/field-name overhead is even added, so low-consolidation
      requests can need ~2x+ input tokens, not ~1x.
    A flat 3x multiplier (chars, not tokens — already ~1.6x over real
    token count on its own) covers this with real margin. Cost is billed
    by tokens actually generated, not this ceiling, and neither RPD nor
    TPM is threatened by a bigger ceiling that mostly goes unused, so
    erring generous costs nothing.

    **Tried raising the floor 8192 -> 16384, reverted same day, found live
    2026-09-19** — a real cross-chain-merge run against this file's
    OpenRouter provider ("nvidia/nemotron-3-ultra-550b-a55b:free", a
    reasoning model) hit the *floor* itself, not the 3x-scaled value: a
    small 11-product group (prompt_tokens=1128) still produced
    completion_tokens=8192 with finish_reason="length" — hidden
    chain-of-thought ate the whole floor before the closing JSON. Raising
    the floor to 16384 to fix this made it *worse*, not better: the same
    request against the same model then hung past a 75s client timeout
    instead of failing fast (killed by an OS-level `timeout` wrapper, not
    by httpx's own timeout= — confirmed the process was genuinely still
    blocked in the socket read, not just slow to report). Root cause is
    almost certainly this model being one of the largest/slowest on
    OpenRouter's free tier (550B params) under real load, not this
    function — a bigger token ceiling just gives it more room to run long
    instead of truncating. Reverted to the known-imperfect 8192 floor
    (still truncates some requests, but fails within the existing
    retry/skip logic instead of hanging) rather than ship an unverified
    worse value. Don't re-raise this floor without confirming on a live
    call first — the failure mode isn't obvious from the response alone."""
    return min(32768, max(8192, int(len(prompt) * 3)))


def _message_params(prompt: str, system_prompt: str) -> dict:
    return {
        "model": MODEL,
        "max_tokens": _estimate_max_tokens(prompt),
        "system": system_prompt,
        "messages": [{"role": "user", "content": prompt}],
    }


def _embedded_error_code(resp: httpx.Response) -> int | None:
    """OpenRouter sometimes wraps an upstream provider's own 429 as an HTTP
    200 with an embedded {"error": {"code": 429}} body instead of a real
    429 status — confirmed live 2026-08-31 (minimax-m3:free via GMICloud
    under sustained load). _post_with_retry's status_code check alone can't
    see this, so callers need to peek at the body too before trusting a 200."""
    if resp.status_code != 200:
        return None
    try:
        body = resp.json()
    except ValueError:
        return None
    if isinstance(body, dict) and isinstance(body.get("error"), dict):
        return body["error"].get("code")
    return None


def _post_with_retry(url: str, **kwargs) -> httpx.Response:
    """Both providers' free/low tiers 429 under any real concurrency, and
    Gemini's free tier is also just slow enough to occasionally blow a 60s
    read timeout outright — retry both rather than failing a whole request
    (and losing every other item's progress in the same run) over either.
    Gemini's 503 "high demand" (2026-09-30: over half of all requests on
    gemini-3.6-flash) is transient too — retried with a longer backoff."""
    for attempt in range(5):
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
        wait = 2**attempt * 2
        print(f"  rate limited, retrying in {wait}s...")
        time.sleep(wait)
    resp = httpx.post(url, **kwargs)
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


def _gemini_max_tokens(prompt: str) -> int:
    """Non-lite Gemini models think before answering, and thinking tokens
    count against maxOutputTokens. On 2026-09-30, gemini-3-flash-preview hit
    MAX_TOKENS with only 3,432 of a 13,866 cap left for the JSON. So they
    get a flat thinking allowance on top of the answer estimate."""
    extra = 0 if "lite" in GEMINI_MODEL else 16384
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


def call_gemini(prompt: str, system_prompt: str) -> str:
    global _last_gemini_call
    wait = GEMINI_MIN_INTERVAL_SEC - (time.monotonic() - _last_gemini_call)
    if wait > 0:
        time.sleep(wait)

    resp = _post_with_retry(
        GEMINI_URL.format(model=GEMINI_MODEL),
        headers={"x-goog-api-key": _require_gemini_key()},  # header, not ?key= — the URL (and its key) is printed in every HTTP error
        json={
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "maxOutputTokens": _gemini_max_tokens(prompt),
            },
        },
        timeout=180,
    )
    _last_gemini_call = time.monotonic()
    body = resp.json()
    candidate = body["candidates"][0]
    finish_reason = candidate.get("finishReason")
    if finish_reason and finish_reason != "STOP":
        usage = body.get("usageMetadata", {})
        print(
            f"  [diagnostic] finishReason={finish_reason} "
            f"promptTokens={usage.get('promptTokenCount')} "
            f"outputTokens={usage.get('candidatesTokenCount')} "
            f"thoughtsTokens={usage.get('thoughtsTokenCount')} "
            f"maxOutputTokens={_gemini_max_tokens(prompt)}"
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

# z-ai/glm-5.2:free's context window (input+output combined) is 32,768
# tokens — confirmed live 2026-09-24 via OpenRouter's own 400 error body
# ("This endpoint's maximum context length is 32768 tokens. However, you
# requested about 36804 tokens (4036 of text input, 32768 in the
# output)."), the EXACT same failure class already found and fixed for
# Cloudflare Workers AI's model the same day (see _workers_ai_max_tokens()
# above) — `_estimate_max_tokens()` is shared across every provider and
# was never told about any per-model context-window ceiling, so it
# requested the full 32768 as OUTPUT alone, leaving zero room for input.
# A real sharded category-backfill run failed 100% of its chunks this way
# before this was diagnosed. This constant is specific to the CURRENT
# OPENROUTER_MODEL default — if that default changes to a model with a
# different real context window, re-verify this the same way (a live
# call against a real, full-size prompt) rather than assume it still
# applies.
OPENROUTER_CONTEXT_WINDOW = 32768


def _openrouter_max_tokens(prompt: str, system_prompt: str) -> int:
    # Same reasoning/values as _workers_ai_max_tokens(): ~1.4 chars/token
    # generous estimate, 1000-token safety margin, capped at 16384 (not
    # the full remaining headroom) since OPENROUTER_MODEL is also a
    # reasoning-capable model in some configurations and a bigger ceiling
    # risks trading a fast truncation failure for a slow hang — same
    # nemotron-3-ultra lesson already documented above.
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
            # was _estimate_max_tokens(prompt) — the unrelated shared
            # ceiling, not what this call actually requested; fixed
            # 2026-09-24 alongside the same bug in call_workers_ai()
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


# Groq's free tier also caps a SINGLE request at 8,000 tokens (input +
# max_tokens) — "tokens per minute (TPM): Limit 8000", returned as 413
# Payload Too Large, which no retry fixes (found 2026-09-26). So max_tokens
# is fitted into what's left under the cap (~1.4 chars/token, the same
# generous estimate as _openrouter_max_tokens), and categorize.py packs
# stage B smaller for this caller via `stage_b_max_chars` below.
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

# @cf/qwen/qwen3-30b-a3b-fp8's TOTAL context window (input+output combined)
# is 32,768 tokens — confirmed live 2026-09-24 via Cloudflare's own 400
# error body ("This model's maximum context length is 32768 tokens...your
# prompt contains 13986 characters...more than 0 characters, which is the
# upper bound for 0 input tokens"). `_estimate_max_tokens()` above is
# shared across every provider and was never told about any per-model
# context-window ceiling — it happily requested 32768 OUTPUT tokens alone
# for a real 100-item classify prompt, leaving zero budget for the actual
# input and guaranteeing a 400 on every non-trivial request (a real
# category-backfill shard failed 81/81 chunks this way, not from
# throttling). Reserve real input-token headroom before capping.
WORKERS_AI_CONTEXT_WINDOW = 32768


def _workers_ai_max_tokens(prompt: str, system_prompt: str) -> int:
    # Same ~1.58 chars/token Cyrillic density this file's own
    # _estimate_max_tokens() docstring already measured live — round UP
    # (divide by a smaller chars-per-token) so the input-token estimate
    # errs generous, never leaves less real headroom than assumed.
    estimated_input_tokens = int((len(prompt) + len(system_prompt)) / 1.4)
    headroom = WORKERS_AI_CONTEXT_WINDOW - estimated_input_tokens - 1000  # safety margin
    # First cut capped at 8192 (matching the floor already proven safe
    # elsewhere in this file) — wrong for THIS model specifically, found
    # live 2026-09-24 the same day: real prompt_tokens for a 100-item
    # classify request run ~7700-9200, leaving ~22,000-24,000 tokens of
    # real headroom, but the 8192 cap left most responses truncating
    # mid-JSON ("Unterminated string...") well before hitting any real
    # context-window limit — a majority of a real 81-chunk shard failed
    # this way. Raised to 16384 (roughly half the real observed headroom,
    # not the full amount) specifically BECAUSE this model is a confirmed
    # reasoning model (see call_workers_ai()'s own comment — real
    # reasoning/reasoning_content fields burning completion tokens even on
    # trivial prompts) — this file's own nemotron-3-ultra incident already
    # documents a bigger ceiling making a reasoning model hang past its
    # client timeout instead of failing fast, on a much larger (550B)
    # model. Not fully live-verified at 16384 specifically (the account
    # was mid-throttle, 429, when this was tested) — if truncation is
    # still common at this value, or if a request instead starts hanging
    # near the 90s call_workers_ai() timeout, that's the signal to
    # re-investigate rather than blindly raise this further.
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
    # Cloudflare wraps a standard OpenAI-shaped chat-completion response
    # inside its own {result, success, errors, messages} envelope —
    # confirmed live 2026-09-19 (a first guess at body["result"]["response"]
    # KeyError'd; the real shape is body["result"]["choices"][0]["message"]
    # ["content"], one level deeper than every other OpenAI-compatible
    # provider here). This is also confirmed a REASONING model (real
    # "reasoning"/"reasoning_content" fields in the response, burning real
    # completion tokens on chain-of-thought even for trivial prompts) —
    # same risk class _estimate_max_tokens' own docstring already warns
    # about for OpenRouter's nemotron model. Watch finish_reason on real
    # extraction-sized batches before trusting this at scale.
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
            # was _estimate_max_tokens(prompt) — the shared, unrelated
            # ceiling function, not what this call actually requested;
            # printed a misleading 32768 here even once the real request
            # was correctly capped at 8192/16384, found live 2026-09-24
            # right after fixing the request itself
            f"max_tokens={_workers_ai_max_tokens(prompt, system_prompt)}"
        )
    return choice["message"]["content"]


_PROVIDERS = {
    "anthropic": call_llm,
    "gemini": call_gemini,
    "openrouter": call_openrouter,
    "grok": call_grok,
    "groq": call_groq,
    "mistral": call_mistral,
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
    "workers_ai": WORKERS_AI_MODEL,
}


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]
