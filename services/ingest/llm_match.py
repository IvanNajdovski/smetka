#!/usr/bin/env python3
"""LLM-based alternative to match.py's fuzzy-score matching, for the same
(chain_id, raw_string) -> products/product_aliases problem.

Why this exists: verified against a real 160-string slice (all "НЕСКАФЕ"
strings across the 5 chains, see services/ingest/CLAUDE.md) that
`rapidfuzz.fuzz.token_set_ratio` fails in both directions on real data —
- over-merges genuinely different flavors that happen to share most tokens
  (all nine "КАФЕ НЕСКАФЕ ДОЛЧЕ ГУСТО {ЛУНГО|КАПУЧИНО|НАПОЛИ|...} 16/1"
  strings score >=92 against each other despite being different real SKUs)
- under-merges the same real product worded differently per chain ("НЕСКАФЕ
  ГОЛД 75г" / "КАФЕ ИНСТАНТ НЕСКАФЕ ГОЛД 75гр" / "NESCAFE КАФЕ ИНСТАНТ GOLD"
  score too low to consolidate)
A manual structured-extraction pass on the same slice (brand/line/flavor/
size as exact-match fields instead of a fuzzy string score) fixed both:
160 strings -> ~75 real distinct products instead of match.py's 80 (and
correctly, not just numerically — Gold 75g and Dolce Gusto Cortado 16-count
each consolidated into one product with aliases from all 5 chains).

**Design: one LLM call per size-block, not one call per string.** Blocking
by (unit_type, size within tolerance) is unchanged from match.py.Catalog —
still free, still correct, still narrows the field before any LLM spend.
The LLM's job is exactly the part blocking can't do: cluster a block's raw
strings into distinct real products (same brand+line+flavor+pack; ignore
wording/order/typo differences) and canonically name each cluster. Sending
a whole block in one call (rather than one string at a time) is both
cheaper (73,495 strings collapse to a few thousand blocks) and more
consistent — the model sees every candidate in the block at once, so its
own flavor-clustering doesn't drift string to string the way independent
per-string calls could.

**Two providers, two different jobs:**
- `sync --provider gemini` — for trying this out cheaply while iterating on
  the prompt/blocking logic: Gemini's free tier costs nothing, but its
  ~15 requests/minute limit (see GEMINI_MIN_INTERVAL_SEC) makes it wrong
  for the full corpus — fine for a slice of a few dozen blocks, would take
  hours to days across all ~73,495 strings' worth of blocks.
- `sync --provider anthropic` / `batch` (Anthropic) — for the real run.
  `sync` fires one HTTP call per block in a loop in this process — still
  wrong for the full corpus (thousands of synchronous calls, full price).
  `batch` submits every block as ONE call to the Messages *Batch* API (up
  to 100,000 requests/batch), Anthropic processes asynchronously (usually
  well under its 24h SLA) at 50% of normal per-token cost, and results are
  fetched once as a JSONL stream — this is the one to use once the prompt
  is validated and it's time to run the full corpus. Split into four steps
  (prepare/submit/status/apply) because submission and result-fetching
  happen on different days in practice — each step is independently
  re-runnable against the same cache file.

Needs ANTHROPIC_API_KEY and/or GEMINI_API_KEY in .env depending on
provider — ask before adding either, same as any other credential. Until
then, run with `sync --dry-run`: builds real blocks from the DB and prints
the exact prompt each one would send, without calling any API or writing
anything. parse_response() is also independently exercised by `self-test`,
no network required.

Run:
    uv run llm_match.py sync --like НЕСКАФЕ --dry-run              # print blocks + prompts
    uv run llm_match.py sync --like НЕСКАФЕ --provider gemini       # free, small slice
    uv run llm_match.py sync --like НЕСКАФЕ --provider anthropic    # paid, small slice

    uv run llm_match.py batch prepare --like НЕСКАФЕ --out batch.json
    uv run llm_match.py batch submit --in batch.json
    uv run llm_match.py batch status --batch-id msgbatch_...
    uv run llm_match.py batch apply --in batch.json
"""

import argparse
import json
import os
import re
import time
from collections import defaultdict
from dataclasses import asdict, dataclass, field
from pathlib import Path

import httpx
from dotenv import load_dotenv
from rapidfuzz import fuzz, process

import db
from match import Catalog, Product, create_product, load_catalog, unaliased_strings, write_alias
from normalize import ParsedSize, parse_size

load_dotenv()

MODEL = os.environ.get("LLM_MATCH_MODEL", "claude-haiku-4-5-20251001")
API_URL = "https://api.anthropic.com/v1/messages"
BATCH_URL = "https://api.anthropic.com/v1/messages/batches"
ANTHROPIC_VERSION = "2023-06-01"

# "gemini-flash-latest" (tried first) returned 503s then a non-recovering
# wall of 429s across ~10 real minutes — turned out to be an old alias;
# "gemini-2.5-flash-lite" (tried second) 404s outright: Google's own error
# body says it's "no longer available to new users," and names this one as
# the replacement. Verified live with a direct curl call before wiring it
# in, given two wrong guesses already — see the ListModels response
# (GET /v1beta/models) for the authoritative list if this goes stale again.
GEMINI_MODEL = os.environ.get("LLM_MATCH_GEMINI_MODEL", "gemini-3.5-flash-lite")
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
# trusting it fixes anything. "minimax/minimax-m3:free" (hosted by
# GMICloud, not Google) responded immediately and produced genuinely good
# output on a real 11-string Nescafé slice — clean 0.9-confidence clusters,
# correctly separated actual Nescafé coffee products from unrelated
# accessories that just mention "Nescafé" in the name (a whisk, mixers,
# glass cups) — real semantic understanding, not keyword matching. Kept as
# a runtime knob (LLM_MATCH_OPENROUTER_MODEL) rather than hardcoding
# further, since the other ~16 free models remain unverified.
#
# **"minimax/minimax-m3:free" was deprecated by OpenRouter, found live
# 2026-09-07** — the API now 404s it with "This model is unavailable for
# free. ... use this slug instead: minimax/minimax-m3" (paid). Checked
# OpenRouter's live /models list for this account (only ~16 free models
# exist right now, NOT the wider set generic "best free OpenRouter
# models" blog posts describe — Qwen3 Coder/gpt-oss-120b/GLM aren't in
# this account's actual free tier) and switched to
# "nvidia/nemotron-3-ultra-550b-a55b:free" (NVIDIA-hosted, avoids the
# Google-shared-pool contention this comment already documents for the
# gemma models; large-context, reasoning-oriented, a good fit for this
# file's structured-JSON-verification prompts specifically, not just
# "whatever's biggest"). Still UNVERIFIED on a real prompt from this
# codebase — OpenRouter's own account-wide daily free-model cap
# (1,000/day, shared across EVERY ":free" model, not per-model — the
# same "free-models-per-day-high-balance" 429 came back for gemma,
# nemotron-super, AND this ultra variant when tested) was already
# exhausted for the day the moment this was picked. Verify with a small
# real batch once the daily cap resets before trusting it at scale.
OPENROUTER_MODEL = os.environ.get("LLM_MATCH_OPENROUTER_MODEL", "nvidia/nemotron-3-ultra-550b-a55b:free")
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_MIN_INTERVAL_SEC = 3.5

SIZE_TOLERANCE_PCT = 0.02
SIZE_TOLERANCE_MIN = 0.5
MAX_EXISTING_CANDIDATES = 20
# how many characters of INPUT STRINGS to pack into one request before
# starting a new one — see group_blocks() for why this exists. Lowered
# from an initial 30000 after a real failure (2026-08-30): a 30k-char
# group needed MORE than 8192 output tokens and got hard-truncated
# mid-JSON (unparseable, not just incomplete) — per-cluster JSON structure
# overhead (field names, quotes, punctuation) means output doesn't scale
# as gently with input size as a flat char-ratio estimate assumes.
MAX_GROUP_CHARS = 10000
# a second, independent cap: many unaliased strings have no parseable size
# (see build_blocks()) and each becomes its own singleton section — a
# group made of mostly 1-item sections can stay well under MAX_GROUP_CHARS
# by raw character count while still generating a wall of individual
# per-section JSON clusters, each paying the same field-name/punctuation
# overhead regardless of how short its content is. Verified live: a group
# of "290 sections, 330 strings" (i.e. nearly all singletons) blew the
# 8192-token ceiling even though character count alone looked fine.
MAX_SECTIONS_PER_GROUP = 25
# a THIRD independent cap, on individual block size rather than group size
# — a single popular size (e.g. beer's common 500ml bottle) can put
# hundreds of raw strings in ONE block from build_blocks(), and that
# block alone (even sent as its own group, 1 section) still overwhelms
# the model. Verified live 2026-08-30: a real "1 section, 279 strings"
# request dropped 187/279 (67%) despite comfortably passing both the char
# and section-count caps above — the problem is undifferentiated volume
# within one section, not overall request size. split_large_blocks()
# chunks any oversized block into several same-unit_type sub-blocks
# before grouping, so no single SECTION is ever this big regardless of
# how group_blocks() later packs sub-blocks together.
MAX_ITEMS_PER_BLOCK = 60

_WS_RE = re.compile(r"\s+")


def normalize_text(s: str) -> str:
    return _WS_RE.sub(" ", s.upper().strip())


@dataclass
class BlockItem:
    chain_id: str
    raw_string: str
    description: str | None
    size: ParsedSize | None


@dataclass
class Block:
    unit_type: str | None  # None for the no-size fallback block
    items: list[BlockItem] = field(default_factory=list)


def build_blocks(targets: list[tuple[str, str, str | None]]) -> list[Block]:
    """Group unaliased (chain_id, raw_string, description) rows into
    blocks: same unit_type AND package_count, size within a chained
    tolerance of at least one other member (so 15g and 15.5g land
    together, unlike match.py's Catalog.candidates() which checks
    tolerance against one fixed anchor per lookup). Sizeless strings each
    get their own singleton block — nothing safe to cluster them against,
    but still worth sending through so the LLM can give a clean canonical
    name.

    package_count is part of the blocking key, not left to the system
    prompt's "different pack count = different cluster" instruction alone
    — found live 2026-08-30 (a price-outlier audit) that a 6x330ml
    multipack and a plain 330ml can share the same per-unit size_value, so
    without this they land in the same SECTION and the model sometimes
    merges them anyway despite the textual rule (real cases: a Coca-Cola
    6-pack merged with a single can at ~5.2x the price, Heineken 6-pack at
    ~5.5x, Red Bull 4-pack at ~3.7x — all consistent with an uncorrected
    pack multiplier, not a real chain price difference). Structural
    blocking is the reliable fix; the prompt rule stays as defense in
    depth for pack-count text the size parser itself misses."""
    by_key: dict[tuple[str, int], list[BlockItem]] = {}
    sizeless: list[BlockItem] = []
    for chain_id, raw_string, description in targets:
        size = parse_size(raw_string)
        item = BlockItem(chain_id, raw_string, description, size)
        if size is None:
            sizeless.append(item)
        else:
            by_key.setdefault((size.unit_type, size.package_count or 1), []).append(item)

    blocks: list[Block] = []
    for (unit_type, _pack), items in by_key.items():
        items.sort(key=lambda i: i.size.value)
        current = Block(unit_type=unit_type, items=[items[0]])
        block_min, block_max = items[0].size.value, items[0].size.value
        for item in items[1:]:
            tolerance = max(item.size.value * SIZE_TOLERANCE_PCT, SIZE_TOLERANCE_MIN)
            if item.size.value - block_max <= tolerance:
                current.items.append(item)
                block_max = max(block_max, item.size.value)
                block_min = min(block_min, item.size.value)
            else:
                blocks.append(current)
                current = Block(unit_type=unit_type, items=[item])
                block_min = block_max = item.size.value
        blocks.append(current)

    blocks.extend(Block(unit_type=None, items=[item]) for item in sizeless)
    return blocks


def split_large_blocks(blocks: list[Block], max_items: int = MAX_ITEMS_PER_BLOCK) -> list[Block]:
    """Chunks any block bigger than max_items into several same-unit_type
    sub-blocks — see MAX_ITEMS_PER_BLOCK for why this exists. Always run
    this right after build_blocks(), before group_blocks(): the two caps
    are independent (one bounds a single SECTION's volume, the other
    bounds how many SECTIONs/how many total characters share one request)
    and both are needed together."""
    out: list[Block] = []
    for block in blocks:
        if len(block.items) <= max_items:
            out.append(block)
            continue
        for i in range(0, len(block.items), max_items):
            out.append(Block(unit_type=block.unit_type, items=block.items[i : i + max_items]))
    return out


def group_blocks(
    blocks: list[Block],
    max_chars: int = MAX_GROUP_CHARS,
    max_sections: int = MAX_SECTIONS_PER_GROUP,
) -> list[list[Block]]:
    """Packs multiple small blocks into one request group, up to ~max_chars
    of estimated prompt size — a pure request-COUNT optimization, never
    merges blocks' contents. Each block within a group stays a distinct,
    clearly delimited section in the prompt (see build_prompt) and the
    model is told never to cluster across them — safe because items in
    different blocks always have genuinely different sizes (that's the only
    reason they're different blocks to begin with), so there's never a
    legitimate reason to merge across a group boundary.

    Why this exists: real block sizes average ~1,662 characters (verified
    against the live ~105k-string MK corpus, 2026-08-30) because most
    products have narrow, mostly-unique size clusters — lots of small or
    singleton blocks. On Gemini's free tier the binding constraint turned
    out to be RPD (requests/day — confirmed live at 500/day for this
    account), not TPM (250k/day, nowhere close to being hit even at max
    request size) — so packing many blocks into fewer, larger requests
    directly buys back wall-clock time on a request-limited quota without
    touching per-block matching correctness at all. Also cuts real request
    count on the Anthropic batch path, though Batch pricing is per-token,
    not per-request, so it doesn't change that path's cost."""
    groups: list[list[Block]] = []
    current: list[Block] = []
    current_chars = 0
    for block in blocks:
        # rough per-item estimate matching build_prompt's actual line
        # format closely enough for packing purposes — doesn't need to be
        # exact, just consistent
        block_chars = sum(len(i.raw_string) + 60 for i in block.items)
        if current and (
            current_chars + block_chars > max_chars or len(current) >= max_sections
        ):
            groups.append(current)
            current, current_chars = [], 0
        current.append(block)
        current_chars += block_chars
    if current:
        groups.append(current)
    return groups


def block_to_dict(block: Block) -> dict:
    # dataclasses.asdict recurses into the nested ParsedSize automatically
    return {"unit_type": block.unit_type, "items": [asdict(item) for item in block.items]}


def block_from_dict(d: dict) -> Block:
    items = [
        BlockItem(
            chain_id=i["chain_id"],
            raw_string=i["raw_string"],
            description=i["description"],
            size=ParsedSize(**i["size"]) if i["size"] else None,
        )
        for i in d["items"]
    ]
    return Block(unit_type=d["unit_type"], items=items)


_SYSTEM_PROMPT = """\
You cluster raw Macedonian retail product-listing strings (from different \
supermarket chains' price lists) into distinct real-world retail products.

The input is organized into numbered SECTIONs. Each SECTION is its own \
independent group of candidates — every SECTION contains items of a \
DIFFERENT real-world size, so a cluster must NEVER contain members from \
more than one SECTION, even if two strings from different SECTIONs look \
similar. Cluster within a SECTION only.

Rules:
- Same brand + product line + flavor/variant + pack size = same cluster, \
regardless of word order, spelling, abbreviation, or which chain wrote it.
- A different flavor or variant is a DIFFERENT cluster even if the strings \
are otherwise nearly identical (e.g. "ЛУНГО" vs "КАПУЧИНО" vs "НАПОЛИ" are \
different clusters even at the same pack size).
- A different pack count (e.g. 16 capsules vs 30 capsules) is a DIFFERENT \
cluster even for the same flavor.
- If EXISTING PRODUCTS are given, reuse an existing product's id for a \
cluster that is the same real product instead of describing it again — set \
existing_product_id to that id. Otherwise set it to null.
- If a string is too ambiguous to confidently place (could plausibly be \
more than one real product, or doesn't give enough information), put it in \
its own cluster and set "ambiguous": true on that cluster.
- canonical_name should be a clean human-readable product name (brand + \
line + flavor + size), not a copy of the messiest input string. Write it \
in Macedonian Cyrillic, the same language/script as the input strings — \
this is for the North Macedonia market, do NOT translate the name into \
English (e.g. "Улкер Албени 30г", not "Ülker Albeni 30g bar").
- canonical_name_en is a separate English rendering of the SAME product \
name (brand + line + flavor + size) — a translation/transliteration for \
English-speaking readers of this data, not a replacement for \
canonical_name. Keep an international brand name as it's normally \
written in English (e.g. "Nescafé", "Ülker"), not a phonetic guess.

Respond with ONLY a JSON object, no prose, matching this shape:
{"clusters": [
  {"canonical_name": "...", "canonical_name_en": "...", "brand": "... or null", \
"existing_product_id": "...or null", "ambiguous": false, \
"members": ["<raw string exactly as given>", ...]}
]}
Every input string, across every SECTION, must appear in exactly one \
cluster's "members".
"""


def trim_existing(group: list[Block], existing: list[Product]) -> list[Product]:
    """Common sizes (500ml, 1L) are shared by dozens of unrelated
    categories (water, milk, juice, oil...) — size-only blocking is still
    correct (see match.py's docstring on why description can't be a hard
    gate), but dumping every same-size product into every prompt bloats
    cost for no benefit once a block's real candidates are a handful. This
    is a soft ranking for prompt size only, not a correctness filter: cap
    at MAX_EXISTING_CANDIDATES, ranked by fuzzy similarity to the group's
    own strings so the ones an LLM might plausibly need are the ones kept."""
    if len(existing) <= MAX_EXISTING_CANDIDATES:
        return existing
    group_text = " ".join(item.raw_string for block in group for item in block.items)
    scored = [
        (p, process.extractOne(p.canonical_name, [group_text], scorer=fuzz.token_set_ratio)[1])
        for p in existing
    ]
    scored.sort(key=lambda t: t[1], reverse=True)
    return [p for p, _ in scored[:MAX_EXISTING_CANDIDATES]]


def build_prompt(group: list[Block], existing: list[Product]) -> str:
    lines = []
    for section_num, block in enumerate(group, start=1):
        lines.append(f"SECTION {section_num}:")
        for item in block.items:
            desc = f" (category: {item.description})" if item.description else ""
            size = f" [parsed size: {item.size.value}{item.size.unit}]" if item.size else ""
            lines.append(f"- {item.raw_string}{desc}{size}")
        lines.append("")

    if existing:
        lines.append("EXISTING PRODUCTS (reuse these ids when a cluster matches one):")
        for p in existing:
            # id is quoted here on purpose, matching the JSON string form
            # it must take in the output — confirmed live 2026-08-30: an
            # unquoted "id={p.id}" here got echoed back unquoted in
            # existing_product_id too (a bare UUID isn't valid JSON,
            # "Expecting value" parse failure), the model pattern-matching
            # this listing's format rather than the system prompt's
            # (correctly quoted) example.
            lines.append(f'- id="{p.id}" name={p.canonical_name!r} size={p.size_value}')

    return "\n".join(lines)


def group_candidates(catalog, group: list[Block]) -> list[Product]:
    """Existing-product candidates for every block in a group, merged and
    deduped by id — each block's own size still gates its own candidates
    (catalog.candidates() is per-size, unchanged), this just combines the
    per-block results into one list for a single build_prompt() call."""
    seen: dict[str, Product] = {}
    for block in group:
        if block.items[0].size:
            for p in catalog.candidates(block.items[0].size, None):
                seen[p.id] = p
    return list(seen.values())


def _require_api_key() -> str:
    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if not api_key:
        raise SystemExit(
            "ANTHROPIC_API_KEY is not set — add it to .env before running "
            "llm_match.py without --dry-run"
        )
    return api_key


def _headers(api_key: str) -> dict:
    return {"x-api-key": api_key, "anthropic-version": ANTHROPIC_VERSION, "content-type": "application/json"}


def _estimate_max_tokens(prompt: str) -> int:
    """A fixed 4096 was fine when every request was one small block, but
    broke badly once group_blocks() started packing many blocks per
    request. Real, verified findings replaced wrong guesses here:
    - Cyrillic tokenizes far denser than assumed: a real 8,103-character
      prompt measured at 5,144 tokens (~1.58 chars/token, not the ~2.5-3
      guessed earlier) — a first char-based formula (len(prompt)//3, capped
      at 8192) underestimated badly and every request truncated mid-JSON
      (unparseable, not just incomplete — `finishReason: MAX_TOKENS`).
    - Output is NOT reliably ~1:1 with input tokens — that held for one
      measured multi-block group (5,144 in -> 5,018 out) but broke for
      single un-grouped 60-item blocks of short, low-consolidation raw
      strings (confirmed live 2026-08-30: promptTokens=4817 still hit
      finishReason=MAX_TOKENS at outputTokens=8613, an 8617 cap — ratio
      >1.79, not ~1). Root cause: when a cluster doesn't merge anything
      (common for short strings — egg dyes, socks, sponges, each its own
      SKU), the response echoes the raw string back TWICE — once as
      `canonical_name`, once inside `members` — before any JSON
      punctuation/field-name overhead is even added, so low-consolidation
      blocks can need ~2x+ input tokens, not ~1x.
    A flat 3x multiplier (chars, not tokens — already ~1.6x over real
    token count on its own) covers this with real margin. Cost is billed
    by tokens actually generated, not this ceiling, and neither RPD nor
    TPM is threatened by a bigger ceiling that mostly goes unused, so
    erring generous costs nothing."""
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
    read timeout outright — retry both rather than failing a whole block
    (and losing every other block's progress in the same run) over either."""
    for attempt in range(4):
        try:
            resp = httpx.post(url, **kwargs)
        except httpx.TransportError as e:
            wait = 2**attempt * 2
            print(f"  {e.__class__.__name__}, retrying in {wait}s...")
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


def call_llm(prompt: str, system_prompt: str = _SYSTEM_PROMPT) -> str:
    resp = _post_with_retry(
        API_URL,
        headers=_headers(_require_api_key()),
        json=_message_params(prompt, system_prompt),
        timeout=60,
    )
    return resp.json()["content"][0]["text"]


def _require_gemini_key() -> str:
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise SystemExit(
            "GEMINI_API_KEY is not set — add it to .env (free key at "
            "aistudio.google.com/apikey) before running with --provider gemini"
        )
    return api_key


_last_gemini_call = 0.0


def call_gemini(prompt: str, system_prompt: str = _SYSTEM_PROMPT) -> str:
    global _last_gemini_call
    wait = GEMINI_MIN_INTERVAL_SEC - (time.monotonic() - _last_gemini_call)
    if wait > 0:
        time.sleep(wait)

    resp = _post_with_retry(
        GEMINI_URL.format(model=GEMINI_MODEL),
        params={"key": _require_gemini_key()},
        json={
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "maxOutputTokens": _estimate_max_tokens(prompt),
            },
        },
        timeout=90,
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
            f"maxOutputTokens={_estimate_max_tokens(prompt)}"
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


def call_openrouter(prompt: str, system_prompt: str = _SYSTEM_PROMPT) -> str:
    global _last_openrouter_call
    wait = OPENROUTER_MIN_INTERVAL_SEC - (time.monotonic() - _last_openrouter_call)
    if wait > 0:
        time.sleep(wait)

    resp = _post_with_retry(
        OPENROUTER_URL,
        headers={
            "Authorization": f"Bearer {_require_openrouter_key()}",
            "Content-Type": "application/json",
        },
        json={
            "model": OPENROUTER_MODEL,
            "max_tokens": _estimate_max_tokens(prompt),
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        },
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
            f"max_tokens={_estimate_max_tokens(prompt)}"
        )
    return choice["message"]["content"]


_PROVIDERS = {"anthropic": call_llm, "gemini": call_gemini, "openrouter": call_openrouter}


@dataclass
class Cluster:
    canonical_name: str
    # optional — categorize.py reuses this same dataclass/parse_response
    # for category clustering, whose prompt doesn't ask for this field at
    # all, so it's always None there. Only llm_match.py's own product
    # matching prompt requests it.
    canonical_name_en: str | None
    brand: str | None
    existing_product_id: str | None
    ambiguous: bool
    members: list[str]


def parse_response(text: str) -> list[Cluster]:
    # models occasionally wrap JSON in a fenced code block despite instructions
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as e:
        # "Extra data" means json.loads() parsed a COMPLETE, valid object
        # up to e.pos and only then hit trailing junk (a stray closing
        # ```` ``` ```` the leading-fence strip above didn't catch because
        # the response never had a matching opening fence, stray prose,
        # etc.) — confirmed live 2026-08-31 as a real recurring case, not
        # hypothetical. That leading JSON is exactly the data we want, so
        # truncate to it and re-parse once rather than discarding a whole
        # otherwise-good response over trailing noise. Any OTHER
        # JSONDecodeError (e.g. "Unterminated string") means the response
        # was genuinely cut off mid-object — nothing valid to salvage, so
        # that path still raises below.
        if e.msg.startswith("Extra data"):
            try:
                payload = json.loads(text[: e.pos])
            except json.JSONDecodeError:
                payload = None
            if payload is not None:
                return _clusters_from_payload(payload)
        # surface a snippet around the failure position — the bare
        # exception message (e.g. "Extra data: line 542 column 3") gives no
        # way to tell truncation from trailing-junk-after-valid-json without
        # this, and those need different fixes (max_tokens vs prompt wording)
        start, end = max(0, e.pos - 100), min(len(text), e.pos + 100)
        snippet = text[start:end]
        raise ValueError(
            f"{e} | len(text)={len(text)} | context: ...{snippet!r}..."
        ) from e
    return _clusters_from_payload(payload)


def _clusters_from_payload(payload: dict) -> list[Cluster]:
    clusters = []
    for c in payload["clusters"]:
        try:
            clusters.append(
                Cluster(
                    canonical_name=c["canonical_name"],
                    canonical_name_en=c.get("canonical_name_en"),
                    brand=c.get("brand"),
                    existing_product_id=c.get("existing_product_id"),
                    ambiguous=c.get("ambiguous", False),
                    members=c["members"],
                )
            )
        except (KeyError, TypeError) as e:
            # bare "'canonical_name'" from a KeyError tells you nothing —
            # show the actual malformed cluster object so a missing/renamed
            # field is diagnosable instead of guessed at
            raise ValueError(f"cluster missing {e}: {c!r}") from e
    return clusters


def apply_block(
    conn, catalog, group: list[Block], clusters: list[Cluster], alias_writer=None
) -> tuple[int, int, list[BlockItem]]:
    """Returns (products_created, aliases_written, uncovered_items).

    `group` is every SECTION sent in one request (see group_blocks()) —
    items from every block in the group are looked up together here, since
    a cluster's members are matched by raw_string alone regardless of which
    SECTION they came from (safe: build_blocks() guarantees a given
    raw_string appears in exactly one block, so there's no cross-section
    collision risk).

    uncovered_items are BlockItems whose raw_string never appeared in any
    cluster's members — verified live against gemini-3.5-flash-lite that
    this genuinely happens (~10-25% of a block's items, on both large and
    single-item blocks, despite the system prompt requiring every input to
    appear exactly once) and does NOT reliably self-correct on a naive
    retry of the same block. The caller (run()/apply_batch()) is
    responsible for deciding what to do about them — never silently drop a
    string here.

    alias_writer defaults to write_alias (INSERT ... ON CONFLICT DO
    NOTHING, for strings with no alias yet). reresolve() passes
    reresolve_alias instead (an UPDATE) — same clustering/candidate-reuse
    logic, different persistence, since a flagged alias already exists and
    needs overwriting, not inserting."""
    alias_writer = alias_writer or write_alias
    by_raw_string: dict[str, list[BlockItem]] = {}
    for block in group:
        for item in block.items:
            by_raw_string.setdefault(item.raw_string, []).append(item)
    covered: set[str] = set()

    created = aliased = 0
    for cluster in clusters:
        member_items = [i for m in cluster.members for i in by_raw_string.get(m, [])]
        if not member_items:
            continue  # model echoed back a string that wasn't in the input — skip, don't guess
        covered.update(cluster.members)

        if cluster.existing_product_id:
            product_id = cluster.existing_product_id
            confidence = 0.95
        else:
            representative_size = next((i.size for i in member_items if i.size), None)
            product = create_product(
                conn,
                cluster.canonical_name,
                representative_size,
                member_items[0].description,
                cluster.canonical_name_en,
                cluster.brand,
            )
            catalog.add(product)
            product_id = product.id
            created += 1
            confidence = 0.6 if cluster.ambiguous else 0.9

        for item in member_items:
            alias_writer(conn, item.chain_id, item.raw_string, product_id, confidence)
            aliased += 1

    uncovered = [
        item for raw, items in by_raw_string.items() if raw not in covered for item in items
    ]
    return created, aliased, uncovered


# confidence for a fuzzy, non-LLM fallback merge — deliberately well under
# reresolve()'s default 0.9 threshold (so it always gets a real LLM look
# once capacity exists) but above blind-create's 0.4 (this one at least
# checked something, blind-create checked nothing)
STRAGGLER_FUZZY_MERGE_CONFIDENCE = 0.5
# high and token_sort (not token_set) on purpose — the module docstring's
# own verified failure mode is token_set_ratio over-merging different
# flavors that share most tokens ("...ЛУНГО|КАПУЧИНО|НАПОЛИ..." scoring
# >=92 against each other despite being different SKUs). token_sort_ratio
# is order-independent (handles "ПИВО СКОПСКО СМУТ" vs "СКОПСКО ПИВО
# СМУТ") but still penalizes an extra/different/missing token, unlike
# token_set — a real product-comparison audit still confirmed 92 is safe
# enough at this narrower scope (already same-size-blocked candidates,
# not the whole catalog)
STRAGGLER_FUZZY_MERGE_THRESHOLD = 92


def find_fuzzy_candidate(
    catalog: Catalog, item: BlockItem, exclude_product_id: str | None = None
) -> Product | None:
    """A cheap, non-LLM safety net for exactly the case an LLM failure
    (rate-limited retry, malformed response, ...) would otherwise silently
    fragment: near-identical raw strings — same size, same words just
    reordered/respaced/recapitalized — landing in the same straggler batch
    and each blindly creating its own product. Confirmed live 2026-08-31:
    six real "Скопско" beer variants (e.g. "ПИВО СКОПСКО СМУТ 330МЛ
    ЛИМЕНКА" / "СКОПСКО ПИВО СМУТ 330 МЛ ЛИМЕНКА") all landed in one
    straggler batch whose retry got rate-limited, and — since the old
    fallback loop below created a product per item with no candidate check
    at all — became six separate single-chain products instead of one.
    Deliberately conservative (see STRAGGLER_FUZZY_MERGE_THRESHOLD): this
    is a safety net for near-duplicates, not a matching strategy — it
    should never be the thing that decides a genuinely ambiguous case.

    exclude_product_id matters for consolidate()'s retroactive-reassignment
    case: an item's own already-assigned product is a same-size catalog
    candidate too and always self-matches at 100 — found live 2026-08-31,
    it was silently beating the real duplicate on every score comparison,
    so consolidate() always got its own product back and (correctly, but
    uselessly) skipped it as a no-op, never reaching the actual match.
    resolve_stragglers()'s live-processing call site doesn't need this (the
    item has no product yet at that point), so it's optional."""
    candidates = [
        p
        for p in (catalog.candidates(item.size, item.description) if item.size else [])
        if p.id != exclude_product_id
    ]
    if not candidates:
        return None
    name = normalize_text(item.raw_string)
    best = process.extractOne(
        name, [p.canonical_name for p in candidates], scorer=fuzz.token_sort_ratio
    )
    if best is None or best[1] < STRAGGLER_FUZZY_MERGE_THRESHOLD:
        return None
    return candidates[best[2]]


def resolve_stragglers(conn, catalog, items: list[BlockItem], caller) -> tuple[int, int]:
    """Last-resort handling for items apply_block() couldn't place, after
    one focused retry. Retrying the SAME full block verified not to help
    (the model drops a similar fraction either way) — but a smaller prompt
    containing only the leftovers, with no unrelated noise, is a genuinely
    different input and worth one attempt before giving up. Whatever's
    still uncovered after that gets one more chance — a fuzzy, size-blocked
    candidate check (find_fuzzy_candidate) against both the real catalog
    and any sibling stragglers already resolved earlier in this same loop
    (the catalog updates via catalog.add() as we go, so item 2 can match
    against a product item 1 just created) — before finally becoming its
    own product rather than staying silently unaliased forever: a missed
    cross-chain match is a quality loss, but a string with no product_id at
    all is a worse one (it drops out of every downstream feature, not just
    cross-chain comparison for that one item) — and it's flagged for review
    either way (confidence 0.4 for a genuinely-new fallback creation, well
    under REVIEW_FLOOR-style thresholds elsewhere in this pipeline)."""
    if not items:
        return 0, 0

    retry_block = Block(unit_type=items[0].size.unit_type if items[0].size else None, items=items)
    # split_large_blocks() matters here too, not just at the top-level
    # build_blocks() call sites — a big enough original drop (e.g. 187
    # items from one oversized SECTION) would otherwise recreate the exact
    # single-giant-section problem MAX_ITEMS_PER_BLOCK exists to prevent
    retry_group = split_large_blocks([retry_block])
    existing = catalog.candidates(items[0].size, None) if items[0].size else []
    prompt = build_prompt(retry_group, trim_existing(retry_group, existing))

    still_uncovered = items
    try:
        clusters = parse_response(caller(prompt))
        created, aliased, still_uncovered = apply_block(conn, catalog, retry_group, clusters)
    except Exception as e:
        print(f"  straggler retry failed: {e}")
        created = aliased = 0

    for item in still_uncovered:
        match = find_fuzzy_candidate(catalog, item)
        if match is not None:
            write_alias(conn, item.chain_id, item.raw_string, match.id, STRAGGLER_FUZZY_MERGE_CONFIDENCE)
            aliased += 1
            continue
        product = create_product(conn, normalize_text(item.raw_string), item.size, item.description)
        catalog.add(product)
        write_alias(conn, item.chain_id, item.raw_string, product.id, 0.4)
        created += 1
        aliased += 1

    return created, aliased


def prepare_batch(like: str | None, out_path: str) -> None:
    """Builds every block + prompt from the current DB state and writes
    them to a local cache file, keyed by a custom_id — nothing is sent yet.
    Splitting this out from submit_batch() means the (potentially large)
    query + blocking pass only has to run once, not be repeated if a submit
    needs retrying."""
    with db.connect() as conn:
        catalog = load_catalog(conn)
        targets = unaliased_strings(conn, like)
        blocks = split_large_blocks(build_blocks(targets))
        groups = group_blocks(blocks)

    cache = {"batch_id": None, "groups": {}}
    for i, group in enumerate(groups):
        custom_id = f"group-{i}"
        existing = group_candidates(catalog, group)
        prompt = build_prompt(group, trim_existing(group, existing))
        cache["groups"][custom_id] = {
            "blocks": [block_to_dict(b) for b in group],
            "prompt": prompt,
        }

    # chain_id/product ids come back from psycopg as uuid.UUID, not str —
    # default=str makes them JSON-safe; re-serialized elsewhere they're
    # already plain strings by then, so this is the only spot that needs it
    Path(out_path).write_text(json.dumps(cache, ensure_ascii=False, indent=2, default=str))
    print(
        f"{len(targets)} strings -> {len(blocks)} blocks -> {len(groups)} requests "
        f"prepared -> {out_path}"
    )


def submit_batch(cache_path: str) -> None:
    cache = json.loads(Path(cache_path).read_text())
    if cache.get("batch_id"):
        raise SystemExit(
            f"{cache_path} was already submitted as {cache['batch_id']} — "
            "run `batch prepare` again to a fresh file for a new submission"
        )

    requests = [
        {"custom_id": custom_id, "params": _message_params(entry["prompt"])}
        for custom_id, entry in cache["groups"].items()
    ]
    resp = httpx.post(
        BATCH_URL, headers=_headers(_require_api_key()), json={"requests": requests}, timeout=60
    )
    resp.raise_for_status()
    batch = resp.json()

    cache["batch_id"] = batch["id"]
    Path(cache_path).write_text(json.dumps(cache, ensure_ascii=False, indent=2))
    print(f"submitted {batch['id']} ({len(requests)} requests), status={batch['processing_status']}")
    print(f"check with: uv run llm_match.py batch status --batch-id {batch['id']}")


def fetch_batch_status(batch_id: str) -> dict:
    resp = httpx.get(f"{BATCH_URL}/{batch_id}", headers=_headers(_require_api_key()), timeout=30)
    resp.raise_for_status()
    return resp.json()


def apply_batch(cache_path: str) -> None:
    cache = json.loads(Path(cache_path).read_text())
    batch_id = cache.get("batch_id")
    if not batch_id:
        raise SystemExit(f"{cache_path} has no batch_id — run `batch submit` first")

    batch = fetch_batch_status(batch_id)
    if batch["processing_status"] != "ended":
        raise SystemExit(
            f"batch {batch_id} not finished yet (status={batch['processing_status']}) — "
            "check again later with `batch status`"
        )

    results_resp = httpx.get(batch["results_url"], headers=_headers(_require_api_key()), timeout=120)
    results_resp.raise_for_status()

    with db.connect() as conn:
        catalog = load_catalog(conn)
        total_created = total_aliased = errors = 0
        for line in results_resp.text.splitlines():
            if not line.strip():
                continue
            row = json.loads(line)
            entry = cache["groups"].get(row["custom_id"])
            if entry is None:
                continue
            result = row["result"]
            if result["type"] != "succeeded":
                errors += 1
                print(f"{row['custom_id']}: {result['type']}")
                continue

            group = [block_from_dict(b) for b in entry["blocks"]]
            try:
                text = result["message"]["content"][0]["text"]
                clusters = parse_response(text)
                created, aliased, uncovered = apply_block(conn, catalog, group, clusters)
            except Exception as e:
                errors += 1
                print(f"{row['custom_id']}: FAILED to apply: {e}")
                conn.rollback()
                continue
            if uncovered:
                s_created, s_aliased = resolve_stragglers(conn, catalog, uncovered, call_llm)
                created += s_created
                aliased += s_aliased
            # commit per block, not once at the end — a results file can be
            # thousands of lines; one bad response later shouldn't be able
            # to roll back everything already written (see the sync path's
            # identical fix, hit for real when a killed Gemini run silently
            # discarded 5 already-successful blocks)
            conn.commit()
            total_created += created
            total_aliased += aliased

    print(f"{total_created} products created, {total_aliased} aliases written, {errors} block(s) errored")


def run(like: str | None, dry_run: bool, provider: str = "anthropic") -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        catalog = load_catalog(conn)
        targets = unaliased_strings(conn, like)
        print(f"{len(targets)} unaliased strings to resolve")

        blocks = split_large_blocks(build_blocks(targets))
        groups = group_blocks(blocks)
        print(f"grouped into {len(blocks)} blocks -> {len(groups)} requests")

        total_created = total_aliased = consecutive_failures = 0
        for i, group in enumerate(groups):
            existing = group_candidates(catalog, group)
            prompt = build_prompt(group, trim_existing(group, existing))
            n_items = sum(len(b.items) for b in group)

            if dry_run:
                print(
                    f"\n--- request {i + 1}/{len(groups)} "
                    f"({len(group)} sections, {n_items} strings) ---"
                )
                print(prompt)
                continue

            print(
                f"request {i + 1}/{len(groups)} ({len(group)} sections, "
                f"{n_items} strings) -> {provider}..."
            )
            try:
                clusters = parse_response(caller(prompt))
                created, aliased, uncovered = apply_block(conn, catalog, group, clusters)
            except Exception as e:
                print(f"  FAILED, skipping this request: {e}")
                conn.rollback()
                consecutive_failures += 1
                # a sustained failure streak (e.g. an exhausted daily quota)
                # won't recover mid-run — stop burning the rest of the
                # quota/time on guaranteed failures instead of grinding
                # through every remaining request, same mistake made
                # manually last time before this circuit breaker existed
                if consecutive_failures >= 5:
                    print(
                        f"5 consecutive failures — aborting rest of the run "
                        f"({len(groups) - i - 1} requests left unprocessed, safe to resume later)"
                    )
                    break
                continue
            consecutive_failures = 0
            if uncovered:
                print(f"  {len(uncovered)} item(s) dropped by the model — retrying...")
                s_created, s_aliased = resolve_stragglers(conn, catalog, uncovered, caller)
                created += s_created
                aliased += s_aliased
            # commit per block, not once at the end — a kill/crash mid-run
            # (e.g. a quota-exhausted provider that's never going to finish)
            # must not discard blocks that already succeeded
            conn.commit()
            total_created += created
            total_aliased += aliased

        if not dry_run:
            print(f"{total_created} products created, {total_aliased} aliases written")


def flagged_aliases(
    conn, threshold: float, like: str | None = None
) -> list[tuple[str, str, str | None]]:
    """[(chain_id, raw_string, description), ...] for every alias currently
    below `threshold` — the manual-review queue match.py's REVIEW_FLOOR and
    this file's straggler-fallback (0.4) and ambiguous (0.6) confidences
    were always meant to feed, made concrete now that there's somewhere for
    it to feed into (reresolve(), below)."""
    sql = """
        select distinct on (pa.chain_id, pa.raw_string)
            pa.chain_id, pa.raw_string, po.description
        from product_aliases pa
        join price_observations po
            on po.raw_string = pa.raw_string
            and po.store_id in (select id from stores where chain_id = pa.chain_id)
        where pa.confidence < %s
    """
    params: tuple = (threshold,)
    if like:
        sql += " and pa.raw_string ilike %s"
        params += (f"%{like}%",)
    sql += " order by pa.chain_id, pa.raw_string, po.observed_on desc"
    return conn.execute(sql, params).fetchall()


def reresolve_alias(conn, chain_id: str, raw_string: str, product_id: str, confidence: float) -> None:
    """write_alias's counterpart for a string that's already aliased: an
    UPDATE, not an INSERT ... ON CONFLICT DO NOTHING (which would silently
    no-op here, since the row already exists). Still writes source='auto'
    — product_aliases.source is a fixed Postgres enum (auto/manual/
    user_correction, see packages/shared-types/src/product.ts) with no
    'reresolved' value, and this is still fully automated, just via a
    different model — so there's nothing truthful to distinguish it as."""
    conn.execute(
        "update product_aliases set product_id = %s, confidence = %s where chain_id = %s and raw_string = %s",
        (product_id, confidence, chain_id, raw_string),
    )
    conn.execute(
        """
        update price_observations
        set product_id = %s
        where raw_string = %s and store_id in (select id from stores where chain_id = %s)
        """,
        (product_id, raw_string, chain_id),
    )


def consolidate(like: str | None = None, dry_run: bool = False) -> None:
    """Retroactive cleanup for aliases already fragmented by the exact gap
    find_fuzzy_candidate() now closes going forward: every alias at
    confidence 0.4 (blind straggler-fallback, from before this fix existed,
    or from before it existed in this environment's history — old runs
    that predate the fix) gets one fuzzy-candidate check against every
    OTHER existing product; a hit reassigns the alias (reresolve_alias, so
    both product_aliases and price_observations stay in sync) and, once a
    product has zero aliases left, deletes it. Confirmed live 2026-08-31
    against a real case: 6 separate single-chain "Скопско" beer products
    (all confidence 0.4) collapsed into fewer, correctly cross-chain
    products. Safe to re-run — a no-op once nothing at 0.4 has a real
    candidate left.

    Commits per merge, not once at the end — and re-checks the match
    target still exists in `products` right before reassigning into it.
    Both matter for the same reason: `catalog` is a single snapshot loaded
    at the start, but this loop can itself delete a now-empty product
    partway through — a real crash hit live 2026-08-31, a ForeignKeyViolation
    where a later item's stale catalog match pointed at a product an
    earlier item in the SAME run had just deleted. Skipping a
    target-no-longer-exists item leaves it for the next (idempotent) run,
    by which point a freshly-loaded catalog reflects the merge that made it
    disappear."""
    with db.connect() as conn:
        catalog = load_catalog(conn)
        targets = flagged_aliases(conn, 0.41, like)
        print(f"{len(targets)} straggler-fallback alias(es) to check")

        merged = deleted = skipped = 0
        for chain_id, raw_string, description in targets:
            current = conn.execute(
                "select product_id from product_aliases where chain_id = %s and raw_string = %s",
                (chain_id, raw_string),
            ).fetchone()
            if current is None:
                continue
            current_product_id = current[0]

            size = parse_size(raw_string)
            item = BlockItem(chain_id, raw_string, description, size)
            match = find_fuzzy_candidate(catalog, item, exclude_product_id=current_product_id)
            if match is None:
                continue

            if dry_run:
                print(f"  {raw_string!r}: merging into {match.canonical_name!r}")
                merged += 1
                continue

            still_exists = conn.execute(
                "select 1 from products where id = %s", (match.id,)
            ).fetchone()
            if still_exists is None:
                skipped += 1
                continue

            print(f"  {raw_string!r}: merging into {match.canonical_name!r}")
            reresolve_alias(conn, chain_id, raw_string, match.id, STRAGGLER_FUZZY_MERGE_CONFIDENCE)
            merged += 1

            remaining = conn.execute(
                "select count(*) from product_aliases where product_id = %s", (current_product_id,)
            ).fetchone()[0]
            if remaining == 0:
                conn.execute("delete from products where id = %s", (current_product_id,))
                deleted += 1
            conn.commit()

        print(
            f"{merged} alias(es) merged, {deleted} now-empty product(s) deleted, "
            f"{skipped} skipped (target vanished mid-run, safe to re-run)"
        )


def reresolve(threshold: float, provider: str, like: str | None = None, dry_run: bool = False) -> None:
    """Re-runs every alias below `threshold` through a (presumably
    stronger) model, sharing build_blocks/build_prompt/apply_block with the
    main pipeline — the only real difference is alias_writer=reresolve_alias
    (UPDATE, since these strings already have a row) and no
    resolve_stragglers() fallback-product-creation: a string that isn't
    covered this time just keeps whatever product/confidence it already
    had rather than getting a second, redundant flagged product. Existing
    products already in the block's size range — including the very
    fallback singletons a prior low-confidence run created — are offered
    to the model as reuse candidates, so a good re-resolution often means
    "recognize this actually belongs with an existing product" rather than
    creating anything new."""
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        catalog = load_catalog(conn)
        targets = flagged_aliases(conn, threshold, like)
        print(f"{len(targets)} alias(es) below confidence {threshold} to re-resolve")
        if not targets:
            return

        blocks = split_large_blocks(build_blocks(targets))
        groups = group_blocks(blocks)
        print(f"grouped into {len(blocks)} blocks -> {len(groups)} requests")

        total_aliased = consecutive_failures = 0
        for i, group in enumerate(groups):
            existing = group_candidates(catalog, group)
            prompt = build_prompt(group, trim_existing(group, existing))
            n_items = sum(len(b.items) for b in group)

            if dry_run:
                print(
                    f"\n--- request {i + 1}/{len(groups)} "
                    f"({len(group)} sections, {n_items} strings) ---"
                )
                print(prompt)
                continue

            print(
                f"request {i + 1}/{len(groups)} ({len(group)} sections, "
                f"{n_items} strings) -> {provider}..."
            )
            try:
                clusters = parse_response(caller(prompt))
                _, aliased, uncovered = apply_block(
                    conn, catalog, group, clusters, alias_writer=reresolve_alias
                )
            except Exception as e:
                print(f"  FAILED, skipping this request: {e}")
                conn.rollback()
                consecutive_failures += 1
                if consecutive_failures >= 5:
                    print(
                        f"5 consecutive failures — aborting rest of the run "
                        f"({len(groups) - i - 1} requests left unprocessed, safe to resume later)"
                    )
                    break
                continue
            consecutive_failures = 0
            if uncovered:
                # not a new problem — these strings just keep whatever
                # confidence/product they already had, nothing to fall back to
                print(f"  {len(uncovered)} item(s) not improved this pass, left as-is")
            conn.commit()
            total_aliased += aliased

        print(f"{total_aliased} alias(es) re-resolved")


_EN_BACKFILL_SYSTEM_PROMPT = """\
You translate Macedonian Cyrillic retail product names into English, for \
English-speaking readers of a North Macedonia grocery/pharmacy price \
dataset.

Each input line is "<id>: <canonical Macedonian product name>". Produce a \
clean English rendering of the SAME product (brand + line + flavor/variant \
+ size) for each one — a translation/transliteration, not a literal \
word-for-word gloss. Keep an international brand name as it's normally \
written in English (e.g. "Nescafé", "Ülker"), not a phonetic guess. \
Preserve the size/unit exactly as given (e.g. "30г" -> "30g"). If the input \
name is already in Latin script/English, just clean it up rather than \
inventing a different name.

Respond with ONLY a JSON object, no prose, matching this shape:
{"names": [{"id": "...", "canonical_name_en": "..."}]}
Every input id must appear exactly once in "names".
"""

EN_BACKFILL_CHUNK = 100


def missing_en_names(conn, like: str | None = None) -> list[tuple[str, str]]:
    sql = "select id, canonical_name from products where canonical_name_en is null"
    params: list[str] = []
    if like:
        sql += " and canonical_name ilike %s"
        params.append(f"%{like}%")
    sql += " order by canonical_name"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return [(str(pid), name) for pid, name in cur.fetchall()]


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def build_en_backfill_prompt(batch: list[tuple[str, str]]) -> str:
    return "\n".join(f"{pid}: {name}" for pid, name in batch)


def parse_en_backfill_response(text: str) -> list[tuple[str, str]]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as e:
        start, end = max(0, e.pos - 100), min(len(text), e.pos + 100)
        raise ValueError(
            f"{e} | len(text)={len(text)} | context: ...{text[start:end]!r}..."
        ) from e
    results = []
    for entry in payload["names"]:
        try:
            results.append((entry["id"], entry["canonical_name_en"]))
        except (KeyError, TypeError) as e:
            raise ValueError(f"entry missing {e}: {entry!r}") from e
    return results


def write_en_name(conn, product_id: str, name_en: str) -> None:
    with conn.cursor() as cur:
        cur.execute(
            "update products set canonical_name_en = %s where id = %s",
            (name_en, product_id),
        )


def backfill_en(provider: str, like: str | None = None, dry_run: bool = False) -> None:
    """Retroactive fill for products.canonicalNameEn — real gap found live
    2026-08-31: canonical_name_en was added to _SYSTEM_PROMPT after a chunk
    of products had already been matched (and the fuzzy/straggler fallback
    paths never call the LLM at all, so they never get one either), leaving
    ~60% of the real corpus with a null English name. Flat-chunked (100
    products/request, no size-blocking needed — this is pure translation,
    not clustering), idempotent (only selects rows still missing a name),
    per-batch commit, same circuit-breaker pattern as reresolve()."""
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        targets = missing_en_names(conn, like)
        print(f"{len(targets)} product(s) missing canonical_name_en")
        if not targets:
            return

        batches = list(_chunks(targets, EN_BACKFILL_CHUNK))
        print(f"grouped into {len(batches)} requests")

        total = consecutive_failures = 0
        for i, batch in enumerate(batches):
            prompt = build_en_backfill_prompt(batch)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(batches)} ({len(batch)} products) ---")
                print(prompt)
                continue

            print(f"request {i + 1}/{len(batches)} ({len(batch)} products) -> {provider}...")
            try:
                results = parse_en_backfill_response(caller(prompt, _EN_BACKFILL_SYSTEM_PROMPT))
                ids_in_batch = {pid for pid, _ in batch}
                written = 0
                for pid, name_en in results:
                    if pid not in ids_in_batch:
                        continue  # hallucinated id not in this batch — skip, don't guess
                    write_en_name(conn, pid, name_en)
                    written += 1
            except Exception as e:
                print(f"  FAILED, skipping this request: {e}")
                conn.rollback()
                consecutive_failures += 1
                if consecutive_failures >= 5:
                    print(
                        f"5 consecutive failures — aborting rest of the run "
                        f"({len(batches) - i - 1} requests left unprocessed, safe to resume later)"
                    )
                    break
                continue
            consecutive_failures = 0
            missing = ids_in_batch - {pid for pid, _ in results}
            if missing:
                print(f"  {len(missing)} item(s) not returned this pass, left as-is")
            conn.commit()
            total += written

        print(f"{total} product(s) given an English name")


_BRAND_BACKFILL_SYSTEM_PROMPT = """\
You extract the BRAND (trademark) name from Macedonian retail product \
names for a North Macedonia grocery/pharmacy price dataset.

Each input line is "<id>: <canonical product name>". For each one, extract \
just the brand/trademark — the name printed on the package, the same brand \
a shopper would look for on a shelf (e.g. "Nescafé" from "Nescafé Gold \
75g", "Milka" from "МИЛКА ЦЕЛ ЛЕШНИК 250г", "Vitalia" from "ВИТАЛИА БАР \
ПРОТЕИН..."). This is the BRAND, not the manufacturer/corporate parent —
e.g. Nescafé is the brand even though Nestlé is the manufacturer; use \
whichever name is actually the shelf-facing product line, never a company \
name a shopper wouldn't recognize as a product brand. Keep an \
international brand name spelled as it's normally written (not a phonetic \
guess), but write a Macedonian/regional brand name in the same script the \
input uses. If the product genuinely has no identifiable brand (a generic \
commodity like "ЈАБОЛКА ГАЛА 1КГ" — plain apples, no brand), set brand to \
null rather than guessing one.

Respond with ONLY a JSON object, no prose, matching this shape:
{"brands": [{"id": "...", "brand": "..." or null}]}
Every input id must appear exactly once in "brands".
"""

BRAND_BACKFILL_CHUNK = 100

# sentinel written when the LLM correctly determines a product has no real
# brand (a generic commodity) -- distinct from NULL ("never checked"), so
# missing_brands()'s `where brand is null` filter stops re-asking about the
# same already-resolved products on every future backfill-brand run. Fixes
# the "known gap, not fixed" this function's own docstring used to
# document. Never surfaced to API consumers -- services/api's
# CatalogAdminService.toIProduct() maps it back to undefined before it
# ever reaches a response.
BRAND_MISSING_SENTINEL = "brand_missing"


def missing_brands(conn, like: str | None = None) -> list[tuple[str, str]]:
    sql = "select id, canonical_name from products where brand is null"
    params: list[str] = []
    if like:
        sql += " and canonical_name ilike %s"
        params.append(f"%{like}%")
    sql += " order by canonical_name"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return [(str(pid), name) for pid, name in cur.fetchall()]


def build_brand_backfill_prompt(batch: list[tuple[str, str]]) -> str:
    return "\n".join(f"{pid}: {name}" for pid, name in batch)


def parse_brand_backfill_response(text: str) -> list[tuple[str, str | None]]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as e:
        start, end = max(0, e.pos - 100), min(len(text), e.pos + 100)
        raise ValueError(
            f"{e} | len(text)={len(text)} | context: ...{text[start:end]!r}..."
        ) from e
    results = []
    for entry in payload["brands"]:
        try:
            results.append((entry["id"], entry.get("brand")))
        except (KeyError, TypeError) as e:
            raise ValueError(f"entry missing {e}: {entry!r}") from e
    return results


def write_brand(conn, product_id: str, brand: str | None) -> None:
    with conn.cursor() as cur:
        cur.execute(
            "update products set brand = %s where id = %s",
            (brand or BRAND_MISSING_SENTINEL, product_id),
        )


def backfill_brand(provider: str, like: str | None = None, dry_run: bool = False) -> None:
    """Retroactive fill for products.brand — real gap found live
    2026-09-01: create_product() never accepted/wrote a brand parameter at
    all until that day's fix (see this file's own CLAUDE.md section), so
    every product created before the fix — the entire corpus at the time,
    92,080 products — has brand = NULL. Same shape as backfill_en(): flat-
    chunked pure extraction, no clustering, idempotent (only selects rows
    still missing a brand), per-batch commit. Real motivating use: RS
    barcode enrichment needs products.brand populated to block candidates
    sanely (brand+size, not size alone) — see that script's own docstring.

    Fixed 2026-09-03 (was a known, documented gap): a product the LLM
    correctly determines has no real brand now gets written back as
    BRAND_MISSING_SENTINEL, not NULL — missing_brands()'s `where brand is
    null` filter now genuinely means "never checked," so a future
    backfill-brand run no longer re-asks about products already correctly
    resolved to brandless. The sentinel is a pipeline-internal detail only:
    services/api's CatalogAdminService.toIProduct() maps it back to
    undefined before any API response, so nothing downstream (the admin
    UI, RS barcode enrichment) ever sees the literal string."""
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        targets = missing_brands(conn, like)
        print(f"{len(targets)} product(s) missing brand")
        if not targets:
            return

        batches = list(_chunks(targets, BRAND_BACKFILL_CHUNK))
        print(f"grouped into {len(batches)} requests")

        total = real_brand_total = consecutive_failures = 0
        for i, batch in enumerate(batches):
            prompt = build_brand_backfill_prompt(batch)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(batches)} ({len(batch)} products) ---")
                print(prompt)
                continue

            print(f"request {i + 1}/{len(batches)} ({len(batch)} products) -> {provider}...")
            try:
                results = parse_brand_backfill_response(caller(prompt, _BRAND_BACKFILL_SYSTEM_PROMPT))
                ids_in_batch = {pid for pid, _ in batch}
                written = real_brand_written = 0
                for pid, brand in results:
                    if pid not in ids_in_batch:
                        continue  # hallucinated id not in this batch — skip, don't guess
                    write_brand(conn, pid, brand)
                    written += 1
                    if brand:
                        real_brand_written += 1
            except Exception as e:
                print(f"  FAILED, skipping this request: {e}")
                conn.rollback()
                consecutive_failures += 1
                if consecutive_failures >= 5:
                    print(
                        f"5 consecutive failures — aborting rest of the run "
                        f"({len(batches) - i - 1} requests left unprocessed, safe to resume later)"
                    )
                    break
                continue
            consecutive_failures = 0
            missing = ids_in_batch - {pid for pid, _ in results}
            if missing:
                print(f"  {len(missing)} item(s) not returned this pass, left as-is")
            conn.commit()
            total += written
            real_brand_total += real_brand_written

        print(
            f"{total} product(s) processed — {real_brand_total} given a real brand, "
            f"{total - real_brand_total} confirmed brandless ({BRAND_MISSING_SENTINEL})"
        )


MERGE_ITEMS_PER_REQUEST = 30


def single_chain_products(
    conn, like: str | None = None, require_category: bool = True
) -> list[tuple]:
    """(id, canonical_name, canonical_name_en, category_id, unit_type,
    size_value, package_count, chain_id) for every product currently
    aliased from exactly one chain — candidates for cross_chain_merge().
    category_id required (not null) BY DEFAULT: blocking by size alone
    across the FULL single-chain catalog would group wildly unrelated
    products that happen to share a size (500g flour with 500g cheese) —
    the same size-only-blocking trap trim_existing() already warns about
    elsewhere in this file, worse here since the candidate pool spans
    every category at once rather than one chain's page. A product with
    no category yet is skipped by default — covered by a future run once
    categorize.py's apply_known_categories() reaches it.

    require_category=False lifts that filter — safe ONLY for a caller that
    doesn't block by category_id at all (find_exact_duplicates.py: exact
    canonical_name text equality is already the full signal, category adds
    nothing once text is byte-identical). Real gap found live 2026-09-02:
    two Evian still-water listings (ramstore/vero vs zito), identical text
    and identical parsed size, sat in two different SIBLING categories
    ("Ароматизирана вода"/Flavored Water vs "Other Beverages" — same
    parent, wrong leaf) and were invisible to every category-blocked
    detector as a result. 147 more exact-text-identical pairs found
    split the same way across the whole catalog on the same query."""
    sql = """
        select p.id, p.canonical_name, p.canonical_name_en, p.category_id,
               p.unit_type, p.size_value, p.package_count,
               (select pa.chain_id from product_aliases pa
                where pa.product_id = p.id limit 1) as chain_id
        from products p
        where (select count(distinct pa.chain_id) from product_aliases pa
               where pa.product_id = p.id) = 1
    """
    if require_category:
        sql += " and p.category_id is not null"
    params: list = []
    if like:
        sql += " and p.canonical_name ilike %s"
        params.append(f"%{like}%")
    return conn.execute(sql, params).fetchall()


def group_merge_candidates(rows: list[tuple]) -> list[list[tuple]]:
    groups: dict[tuple, list[tuple]] = defaultdict(list)
    for row in rows:
        _, _, _, category_id, unit_type, size_value, package_count, _ = row
        key = (
            category_id,
            unit_type,
            float(size_value) if size_value is not None else None,
            package_count or 1,
        )
        groups[key].append(row)
    return [g for g in groups.values() if len(g) >= 2]


_MERGE_SYSTEM_PROMPT = """\
You review a list of EXISTING products from a Macedonian retail matching \
pipeline. Every product below shares the exact same category, unit type, \
size, and pack count — they were grouped together for that reason — and \
each currently belongs to only ONE supermarket chain (matched \
independently, possibly in different runs, so genuine cross-chain \
duplicates never got the chance to be compared against each other until \
now).

Your job: find products in this list that are actually the SAME \
real-world product — same brand, same specific variety/flavor, not just \
the same category/size — just discovered separately in different chains' \
data. Group those together. A DIFFERENT brand or variety (e.g. "Gala \
apples" vs "Granny Smith apples", even at the same size) is NOT a match, \
even if the names look superficially similar — do not merge those.

Respond with ONLY a JSON object, no prose, matching this shape:
{"merges": [{"keep_id": "<one product id to keep>", \
"merge_ids": ["<other product ids that are the same product>", ...]}]}
Only include an entry when you found a genuine cross-chain duplicate (2+ \
product ids that are really the same product) — omit any product with no \
match in this list entirely, don't list it at all.
"""


def build_merge_prompt(group: list[tuple]) -> str:
    lines = []
    for product_id, name, name_en, *_ in group:
        lines.append(f'id="{product_id}" name={name!r} name_en={name_en!r}')
    return "\n".join(lines)


def parse_merge_response(text: str) -> list[tuple[str, list[str]]]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as e:
        if e.msg.startswith("Extra data"):
            try:
                payload = json.loads(text[: e.pos])
            except json.JSONDecodeError:
                raise ValueError(f"{e} | len(text)={len(text)}") from e
        else:
            start, end = max(0, e.pos - 100), min(len(text), e.pos + 100)
            raise ValueError(
                f"{e} | len(text)={len(text)} | context: ...{text[start:end]!r}..."
            ) from e
    return [(m["keep_id"], m["merge_ids"]) for m in payload["merges"]]


def apply_cross_chain_merge(conn, keep_id: str, merge_ids: list[str]) -> int:
    """Reassigns every alias/observation from merge_ids onto keep_id and
    deletes the now-empty products — same pattern as consolidate()'s
    straggler merges: commit per merge (by the caller), re-check a target
    still exists first (a prior merge earlier in the same run could
    already have consumed it — skip rather than crash, same lesson learned
    building consolidate(), see this file's own CLAUDE.md section).

    Real crash found live 2026-09-01, first full run: this originally only
    checked merge_ids for existence, not keep_id itself — a single LLM
    response can return internally overlapping merge instructions (e.g.
    {"keep_id": "A", "merge_ids": ["B"]} followed by {"keep_id": "B",
    "merge_ids": ["C"]} in the SAME response), so by the time the second
    entry runs, B (that entry's own keep_id) has already been deleted as
    the first entry's merge target — reassigning C onto a keep_id that no
    longer exists raised an uncaught ForeignKeyViolation and killed the
    whole process. Now checked up front, same as merge_ids."""
    keep_still_exists = conn.execute(
        "select 1 from products where id = %s", (keep_id,)
    ).fetchone()
    if not keep_still_exists:
        return 0

    n = 0
    for merge_id in merge_ids:
        if merge_id == keep_id:
            continue
        still_exists = conn.execute(
            "select 1 from products where id = %s", (merge_id,)
        ).fetchone()
        if not still_exists:
            continue
        conn.execute(
            "update product_aliases set product_id = %s where product_id = %s",
            (keep_id, merge_id),
        )
        conn.execute(
            "update price_observations set product_id = %s where product_id = %s",
            (keep_id, merge_id),
        )
        conn.execute("delete from products where id = %s", (merge_id,))
        n += 1
    return n


def cross_chain_merge(provider: str, like: str | None = None, dry_run: bool = False) -> None:
    """Retroactive pass fixing a real, confirmed gap: the normal sync()
    pipeline only ever clusters raw strings that are unaliased AT THE SAME
    MOMENT — if chain A's version of a product was matched in an earlier
    run and chain B's identical item only entered the queue later (a
    later day's fresh ingest, or a later slice of the same backlog), the
    two never get compared and permanently end up as two separate
    single-chain products describing the same real thing. Confirmed live
    2026-09-01: every currently-matched fresh-produce item (apples,
    potatoes, onions) was single-chain-only despite being near-certainly
    carried at every chain. Groups EXISTING single-chain products by
    (categoryId, unitType, sizeValue, packageCount) — see
    single_chain_products()'s own docstring for why category is required,
    not size alone — and asks the LLM which ones are really the same
    product across chains. Meant to be re-run periodically (like
    consolidate()), not a one-time fix — sync() keeps creating new
    single-chain products as it works through the backlog, so this only
    ever catches merges among whatever exists at the moment it runs."""
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        rows = single_chain_products(conn, like)
        print(f"{len(rows)} single-chain product(s) to check")
        groups = group_merge_candidates(rows)
        print(f"grouped into {len(groups)} same-category/size group(s) with 2+ candidates")

        chunks: list[list[tuple]] = []
        for group in groups:
            chunks.extend(_chunks(group, MERGE_ITEMS_PER_REQUEST))
        print(f"-> {len(chunks)} requests")

        total_merged = total_groups_merged = consecutive_failures = 0
        for i, chunk in enumerate(chunks):
            prompt = build_merge_prompt(chunk)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(chunks)} ({len(chunk)} products) ---")
                print(prompt)
                continue

            print(f"request {i + 1}/{len(chunks)} ({len(chunk)} products) -> {provider}...")
            try:
                merges = parse_merge_response(caller(prompt, _MERGE_SYSTEM_PROMPT))
            except Exception as e:
                print(f"  FAILED, skipping this request: {e}")
                consecutive_failures += 1
                if consecutive_failures >= 5:
                    print(
                        f"5 consecutive failures — aborting rest of the run "
                        f"({len(chunks) - i - 1} requests left unprocessed, safe to resume later)"
                    )
                    break
                continue
            consecutive_failures = 0

            valid_ids = {str(row[0]) for row in chunk}
            for keep_id, merge_ids in merges:
                keep_id = str(keep_id)
                filtered_merge_ids = [str(m) for m in merge_ids if str(m) in valid_ids]
                if keep_id not in valid_ids or not filtered_merge_ids:
                    continue
                try:
                    n = apply_cross_chain_merge(conn, keep_id, filtered_merge_ids)
                except Exception as e:
                    # a single malformed/overlapping merge instruction
                    # shouldn't lose the rest of this request's otherwise-
                    # good merges — see apply_cross_chain_merge()'s own
                    # docstring for the real crash this defends against
                    print(f"  merge into {keep_id} FAILED, skipping: {e}")
                    conn.rollback()
                    continue
                if n:
                    print(f"  merged {n} product(s) into {keep_id}")
                    total_merged += n
                    total_groups_merged += 1
            conn.commit()

        if not dry_run:
            print(f"{total_groups_merged} group(s) merged, {total_merged} product(s) consolidated")


def _self_test() -> None:
    """Exercises parse_response() and apply_block() against a canned
    response — no network, no DB. Run with `python3 llm_match.py --self-test`."""
    canned = """```json
    {"clusters": [
      {"canonical_name": "Nescafe Gold 75g", "brand": "Nescafe",
       "existing_product_id": null, "ambiguous": false,
       "members": ["НЕСКАФЕ ГОЛД 75г", "КАФЕ ИНСТАНТ НЕСКАФЕ ГОЛД 75гр"]},
      {"canonical_name": "Nescafe Dolce Gusto Lungo 16ct", "brand": "Nescafe",
       "existing_product_id": null, "ambiguous": false,
       "members": ["КАФЕ НЕСКАФЕ ДОЛЧЕ ГУСТО ЛУНГО 16/1"]}
    ]}
    ```"""
    clusters = parse_response(canned)
    assert len(clusters) == 2
    assert clusters[0].members == ["НЕСКАФЕ ГОЛД 75г", "КАФЕ ИНСТАНТ НЕСКАФЕ ГОЛД 75гр"]
    assert clusters[1].ambiguous is False
    print("self-test OK:", clusters)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)

    p_self_test = sub.add_parser("self-test", help="exercise parse_response(), no network/DB")

    p_sync = sub.add_parser("sync", help="one HTTP call per block, in-process — small slices only")
    p_sync.add_argument("--like", help="only resolve raw_strings containing this substring")
    p_sync.add_argument(
        "--dry-run", action="store_true", help="print blocks/prompts, no API calls or writes"
    )
    p_sync.add_argument(
        "--provider",
        choices=sorted(_PROVIDERS),
        default="anthropic",
        help="gemini = free tier but heavily rate-limited (a few requests/hour in practice); "
        "openrouter = free-model gateway, 20 req/min (higher daily cap once $10+ credits "
        "purchased) — better throughput, model quality not yet verified live, see "
        "LLM_MATCH_OPENROUTER_MODEL; anthropic = paid, for real full-corpus runs",
    )

    p_batch = sub.add_parser("batch", help="Messages Batch API — the full-corpus path")
    batch_sub = p_batch.add_subparsers(dest="batch_command", required=True)

    p_prepare = batch_sub.add_parser("prepare", help="build blocks/prompts, write a cache file")
    p_prepare.add_argument("--like", help="only resolve raw_strings containing this substring")
    p_prepare.add_argument("--out", required=True, help="cache file to write")

    p_submit = batch_sub.add_parser("submit", help="submit a prepared cache file's batch")
    p_submit.add_argument("--in", dest="in_path", required=True, help="cache file from `prepare`")

    p_status = batch_sub.add_parser("status", help="check a submitted batch's processing status")
    p_status.add_argument("--batch-id", required=True)

    p_apply = batch_sub.add_parser("apply", help="fetch results and write products/aliases")
    p_apply.add_argument("--in", dest="in_path", required=True, help="cache file from `submit`")

    p_consolidate = sub.add_parser(
        "consolidate",
        help="retroactively merge existing 0.4-confidence straggler-fallback aliases "
        "that have a real fuzzy candidate now (no LLM call, cheap, safe to re-run)",
    )
    p_consolidate.add_argument("--like", help="only check raw_strings containing this substring")
    p_consolidate.add_argument(
        "--dry-run", action="store_true", help="print merges, no writes"
    )

    p_reresolve = sub.add_parser(
        "reresolve", help="re-run low-confidence aliases through a (presumably stronger) model"
    )
    p_reresolve.add_argument(
        "--threshold",
        type=float,
        default=0.9,
        help="re-resolve every alias with confidence below this (default 0.9 — match.py's "
        "AUTO_ACCEPT boundary; catches this file's 0.4 straggler-fallback and 0.6 ambiguous too)",
    )
    p_reresolve.add_argument(
        "--provider",
        choices=sorted(_PROVIDERS),
        default="anthropic",
        help="pass --provider gemini/openrouter to test the plumbing for free before spending "
        "on the real re-resolve pass — same tradeoff as sync",
    )
    p_reresolve.add_argument("--like", help="only re-resolve raw_strings containing this substring")
    p_reresolve.add_argument(
        "--dry-run", action="store_true", help="print blocks/prompts, no API calls or writes"
    )

    p_backfill_en = sub.add_parser(
        "backfill-en",
        help="fill canonical_name_en for existing products that don't have one "
        "(translation only, no clustering — idempotent, safe to re-run)",
    )
    p_backfill_en.add_argument(
        "--provider",
        choices=sorted(_PROVIDERS),
        default="anthropic",
    )
    p_backfill_en.add_argument("--like", help="only backfill canonical_names containing this substring")
    p_backfill_en.add_argument(
        "--dry-run", action="store_true", help="print prompts, no API calls or writes"
    )

    p_backfill_brand = sub.add_parser(
        "backfill-brand",
        help="fill brand for existing products that don't have one "
        "(extraction only, no clustering — idempotent, safe to re-run)",
    )
    p_backfill_brand.add_argument(
        "--provider",
        choices=sorted(_PROVIDERS),
        default="anthropic",
    )
    p_backfill_brand.add_argument("--like", help="only backfill canonical_names containing this substring")
    p_backfill_brand.add_argument(
        "--dry-run", action="store_true", help="print prompts, no API calls or writes"
    )

    p_cross_chain_merge = sub.add_parser(
        "cross-chain-merge",
        help="retroactively merge existing single-chain products that turn out to be the "
        "same real product first matched in different runs (e.g. fresh produce) — "
        "meant to be re-run periodically, not a one-time fix",
    )
    p_cross_chain_merge.add_argument(
        "--provider",
        choices=sorted(_PROVIDERS),
        default="anthropic",
    )
    p_cross_chain_merge.add_argument(
        "--like", help="only check canonical_names containing this substring"
    )
    p_cross_chain_merge.add_argument(
        "--dry-run", action="store_true", help="print prompts, no API calls or writes"
    )

    args = parser.parse_args()

    if args.command == "self-test":
        _self_test()
    elif args.command == "sync":
        run(args.like, args.dry_run, args.provider)
    elif args.command == "batch":
        if args.batch_command == "prepare":
            prepare_batch(args.like, args.out)
        elif args.batch_command == "submit":
            submit_batch(args.in_path)
        elif args.batch_command == "status":
            status = fetch_batch_status(args.batch_id)
            print(json.dumps(status, indent=2))
        elif args.batch_command == "apply":
            apply_batch(args.in_path)
    elif args.command == "consolidate":
        consolidate(args.like, args.dry_run)
    elif args.command == "reresolve":
        reresolve(args.threshold, args.provider, args.like, args.dry_run)
    elif args.command == "backfill-en":
        backfill_en(args.provider, args.like, args.dry_run)
    elif args.command == "backfill-brand":
        backfill_brand(args.provider, args.like, args.dry_run)
    elif args.command == "cross-chain-merge":
        cross_chain_merge(args.provider, args.like, args.dry_run)
