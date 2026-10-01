#!/usr/bin/env python3
"""
SILVER-layer population pass (medallion architecture, adopted 2026-09-04 —
see services/api's schema.ts, silver_products' own comment, and CLAUDE.md's
Build order note) — scoped to Vero + KAM only, same two-chain pilot scope
as the now-superseded catalog_products pass.

Why this exists instead of extending build_catalog.py: that script's own
output was assessed live as "not reliable and not good enough" — its
exact-tuple CROSS-CHAIN matching underperformed the older LLM-clustering
`products` table on the same Vero+KAM scope (94 matches vs 231). This
script deliberately does NOT attempt cross-chain matching at all (that's
GOLD, a separate, not-yet-built layer needing real LLM/human judgment) —
it produces exactly one row per (chain_id, raw_string), the same identity
unit product_aliases already uses, with two real fixes over build_catalog.py:

1. **Brand resolution is case-insensitive.** A live scan found real
   case-duplicate brand rows (e.g. "Камко" vs "КАМКО", "Мамас" vs "МАМАС")
   born from build_catalog.py's exact-text lookup/insert — fixed at the
   data level (merged, see git history around 2026-09-04) but the
   underlying cause was the lookup itself, not the data. known_brand_id()/
   resolve_brand_id() here compare on lower() so a same-brand different-
   casing string always resolves to the SAME existing row instead of
   minting a near-duplicate.
2. **Category is FRESHLY classified for every row, not inherited.** A
   scan of catalog_products' inherited categories found real
   misclassifications (a beer-with-wine-flavor filed under "Вино", a real
   beer product filed under "Кригла"/Mug) that had propagated silently
   from the OLD pipeline. silver_products.categoryId always comes from a
   fresh categorize.py-style classification call against raw_string
   itself; silver_products.categoryRaw keeps products.category (the old
   inherited value) purely as an audit-trail passthrough, never as the
   assigned category.

Reuses rather than duplicates: build_catalog.py's extraction prompt/
parsing/canonical-name-template (_EXTRACT_SYSTEM_PROMPT, build_extract_
prompt, parse_extract_response, _sanitize, build_canonical_name,
_PACKAGING_LABEL_MK — the extraction step itself has no known reliability
problem, only the matching step that consumed its output did), categorize.
py's classify-by-existing-taxonomy helpers, normalize.py's parse_size(),
llm_match.py's provider plumbing (_PROVIDERS, _chunks).

Processes per-CHUNK (extract + brand-resolve + classify + insert, all for
the same ~100-row slice, committed together), not per-PASS across the
whole target pool — real need found live 2026-09-05: an earlier per-pass
version ran all ~407 extraction requests, then all ~407 classify requests,
and only wrote anything to silver_products in a final pass after BOTH
fully completed. Every one of that night's several interrupted runs (a
provider stall, a Gemini daily-quota wall hit twice, a couple of
deliberate restarts) had gotten nowhere near that final pass, so each
one threw away 100% of its progress — dozens of paid-in-wall-clock-time
LLM calls repeated from request 1 for no reason. Chunking the whole
pipeline (not just extraction) means a chunk fully lands in the database
before the next one starts, so a crash/kill/quota-wall loses at most the
one in-flight chunk — already_done_pairs() picks up exactly where a
restart left off.

Run:
    uv run build_silver_products.py --chains vero,kam --dry-run
    uv run build_silver_products.py --chains vero,kam --like "скопско"
    uv run build_silver_products.py --chains vero,kam

For a NEW chain not yet verified against real data, add --staging (writes
to silver_products_staging/brand_aliases_staging, no price_observations
linkage) and run promote_silver_staging.py once the staged rows have been
checked — see that script's own module docstring, and
services/ingest/CLAUDE.md's "silver_products_staging" section, for why:
this session found a bad extraction run land 1,204 cross-row-content-
swapped rows directly in the real table, AND poison the shared
brand_aliases cache, before anyone looked at the data:
    uv run build_silver_products.py --chains newchain --staging
    uv run promote_silver_staging.py --chains newchain          # report only
    uv run promote_silver_staging.py --chains newchain --apply  # promote good rows, drop bad ones
"""

import argparse
import hashlib

import db
from brand_rules import apply_brand_rules, is_blocked_brand_name, is_cacheable_alias
from build_catalog import (
    _EXTRACT_SYSTEM_PROMPT,
    _PACKAGING_LABEL_MK,
    _sanitize,
    build_canonical_name,
    build_extract_prompt,
    parse_extract_response,
)
from categorize import (
    classify_products_two_stage,
    load_main_categories,
    out_of_scope_main_ids,
    trim_existing,
)
from llm_match import _PROVIDERS, _chunks
import normalize

# Lowered from 100 to 40 to 20, found live 2026-09-19 running the first
# real Ramstore+Spar import. At 100: ~80% of extract requests hit
# finish_reason="length" (completion_tokens truncated at whatever
# _estimate_max_tokens(prompt) computed, typically 10-12k for a 100-item
# batch) — root cause: _estimate_max_tokens scales its ceiling off INPUT
# prompt character count (correct for llm_match.py's own clustering task,
# where output echoes input text back), but this file's extract step
# emits a roughly FIXED-size JSON object per item (id/brand/packaging/
# variant) regardless of how long the item's raw string is, so output
# need doesn't track input length the same way. Made worse by
# target_rows() switching alias_id from a real ~36-char UUID to a short
# sequential integer (see that function's own docstring) — the shorter id
# shrank the input prompt's character count, which shrank the
# input-based ceiling proportionally, even though the real per-item output
# cost didn't change. First cut lowered to 40, assuming that would drop
# real per-batch need below _estimate_max_tokens' 8192 floor — WRONG,
# found live on the very next run: a real, verified minority of 40-item
# batches still hit finish_reason="length" at EXACTLY
# completion_tokens=8192 max_tokens=8192 (the floor itself, not the
# input-scaled multiplier — confirmed via the diagnostic print, prompt_
# tokens ~1600 there, well under what would make the multiplier the
# binding constraint). Real per-item output need is NOT constant — some
# raw strings need much more explanation (longer/more ambiguous variant
# text) than others, so no fixed chunk size guarantees zero truncation,
# only a lower failure rate. Lowered further to 20 on that evidence rather
# than raising the shared _estimate_max_tokens floor itself: that
# function's own docstring documents a real hang found raising it for the
# OLD reasoning model (nemotron-3-ultra) — the CURRENT default model
# (inclusionai/ling-3.0-flash-vl:free) doesn't have that specific problem
# verified, but the floor is shared by every other script importing
# _PROVIDERS (build_gold_products.py, categorize.py, the audit scripts),
# so raising it needs its own live verification across those call sites
# too, not just this one — deferred rather than risked without that.
# Lowered further, 20 -> 15, 2026-09-22, after _EXTRACT_SYSTEM_PROMPT
# (build_catalog.py) grew substantially longer (negative examples, a
# product-line-vs-parent-manufacturer tie-breaker, explicit spelling-
# preservation rules — see that file's own comment for why) to fix real
# brand-extraction bugs found auditing the ramstore+spar backlog. A real,
# reproducible regression was found live rolling that prompt out: a
# 20-item chunk at production scale hit finish_reason="length" at exactly
# completion_tokens=8192 (the same floor documented above), even AFTER
# removing a "gloss" scratch-reasoning field that was the first suspected
# cause — the longer prompt itself (not any specific added output field)
# is enough to push the model toward longer per-item completions at 20
# items. Bisected live: 10 items succeeded cleanly, 15 succeeded cleanly,
# 20 truncated — 15 chosen with a safety margin under the confirmed
# boundary rather than the exact edge. Re-verify this number again if
# _EXTRACT_SYSTEM_PROMPT grows further.
CHUNK_SIZE = 15
BRAND_CHUNK = 150

_BRAND_SYSTEM_PROMPT = """\
You are matching raw brand-name strings (as they appear on real product
listings) to canonical brand entities.

You'll get a list of EXISTING BRANDS (id + canonical name) and a list of
NEW raw brand strings that need to be assigned. For each new string,
either:
- match it to an EXISTING brand if it's clearly the same real brand
  (different spelling/casing/script/Latin-vs-Cyrillic transliteration of
  the same name), or
- propose it as a NEW brand if it's genuinely not one of the existing
  ones.

Each new string may come with example product listings it was taken from.
Use them: match an existing brand only when it is plausibly the company
that makes THAT kind of product. A similar-looking name is not enough — a
text in parentheses after an existing brand's name says what it is (e.g.
"Макс (маркер)" is a marker-pen brand, so "MAKS" on a food preservative is
NOT that brand).

If a string is not a brand at all — a product/SKU code ("CAN208210",
"DY-39", "F200"), a generic word or product type ("Durum", "Kubeti",
"Aroma", "Parfem"), a size or a flavour — set "not_a_brand": true and
leave the other fields null. Don't invent a brand from it. Decide this
BEFORE looking for a match: the existing list itself contains some junk
entries (codes and generic words that slipped in earlier), so an existing
entry with the same text does NOT make a string a brand.

Respond ONLY with JSON:
{"assignments": [
  {"raw_text": "...", "existing_brand_id": "..." or null,
   "canonical_name": "..." (the brand's name in Macedonian Cyrillic, as a
   Macedonian shopper would write it — "Кока-Кола", "Јамниг", "Витаминка";
   every word capitalised, abbreviations kept in capitals — required whether
   matched or new, so a new brand can be created with a clean name even
   when existing_brand_id is set; null only when not_a_brand),
   "canonical_name_en": "..." (the brand's official Latin-script name as
   the company itself writes it — "Coca-Cola", "Jamnig", "Vitaminka",
   "L'Oréal"; null only when not_a_brand),
   "not_a_brand": false}
]}
Every input raw_text must appear exactly once in the output.
"""


def already_done_pairs(conn, chains: list[str], staging: bool = False) -> set[tuple[str, str]]:
    """{(chain_id, raw_string), ...} already in silver_products (or
    silver_products_staging, when --staging) — the unique index on
    (chain_id, raw_string) is the natural "done" check here, no separate
    marker column needed (unlike build_catalog.py, which had to check
    price_observations.catalog_product_id since catalog_products itself
    doesn't carry chain_id). A --staging run is resumable against its own
    staging table only — it deliberately does NOT also exclude rows
    already promoted into the real silver_products, since re-staging a
    raw_string that's already confirmed-good is harmless (the promotion
    step's own upsert is idempotent) and this keeps staging/production
    "done" tracking fully independent, simpler to reason about than a
    union of two tables."""
    table = "silver_products_staging" if staging else "silver_products"
    with conn.cursor() as cur:
        cur.execute(
            f"""
            select sp.chain_id, sp.raw_string
            from {table} sp
            join chains c on c.id = sp.chain_id
            where c.slug = any(%s)
            """,
            (chains,),
        )
        return {(str(cid), raw) for cid, raw in cur.fetchall()}


def _in_shard(chain_id: str, raw: str, shard_index: int, shard_count: int) -> bool:
    """Same stable hash-based partition as build_catalog.py — lets two
    (or more) concurrent instances split one target pool with zero
    overlap regardless of chain size imbalance (Vero: 37,029 vs KAM:
    3,654)."""
    digest = hashlib.md5(f"{chain_id}:{raw}".encode()).hexdigest()
    return int(digest, 16) % shard_count == shard_index


def target_rows(
    conn,
    chains: list[str],
    like: str | None = None,
    shard_index: int | None = None,
    shard_count: int | None = None,
    staging: bool = False,
) -> list[tuple[str, str, str, str, str | None, str | None]]:
    """[(alias_id, chain_id, chain_slug, raw_string, chain_sku,
    category_raw), ...] — one row per distinct (chain, raw_string).

    Sources directly from price_observations (the real raw layer), not the
    old products/product_aliases tables (dropped 2026-09-19 — see
    services/ingest/CLAUDE.md's "products/productAliases retired" note).
    The old query used product_aliases purely as a convenient
    already-deduplicated (chain_id, raw_string) list with a free
    category_raw passthrough riding along (products.category, via
    product_aliases.product_id) — neither needs the old table specifically:
    price_observations already IS the primitive (chain_id, raw_string)
    source (deduplicated here via `distinct on`), and category_raw was
    only ever an audit-trail passthrough anyway (never the assigned
    category, see module docstring) — no silver/gold equivalent exists to
    pass through, so it's always None now. alias_id is a synthesized
    sequential index (as a string), unique across this call's whole
    result set — nothing downstream uses it as a real FK, only as an
    opaque per-row id the LLM echoes back in extract/classify responses
    (see build_extract_prompt()'s plain `f"{aid}: {raw}"` format), so a
    short synthetic id is both correct and cheaper on prompt tokens than
    a real UUID or a composite chain_id:raw_string string would be."""
    done = already_done_pairs(conn, chains, staging=staging)
    sql = """
        select distinct on (s.chain_id, po.raw_string)
            s.chain_id, c.slug, po.raw_string
        from price_observations po
        join stores s on s.id = po.store_id
        join chains c on c.id = s.chain_id
        where c.slug = any(%s)
    """
    params: list = [chains]
    if like:
        sql += " and po.raw_string ilike %s"
        params.append(f"%{like}%")
    sql += " order by s.chain_id, po.raw_string"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        filtered = [
            (str(cid), slug, raw)
            for cid, slug, raw in cur.fetchall()
            if (str(cid), raw) not in done
            and (shard_count is None or _in_shard(str(cid), raw, shard_index, shard_count))
        ]
        return [(str(i), cid, slug, raw, None, None) for i, (cid, slug, raw) in enumerate(filtered)]


def known_brand_id(conn, raw_text: str, staging: bool = False) -> str | None:
    """Exact match first, case-insensitive fallback only when unambiguous
    — real bug found live 2026-09-05: the OLD (pre-existing, from
    build_catalog.py) brand_aliases data already contains conflicting
    case-variant rows for the same text pointing at DIFFERENT brands
    (e.g. "ДОВЕ" -> the wrong brand "Eco York" from 2026-09-03, "Дове" ->
    the correct "Dove" from 2026-09-04) — a pure case-insensitive lookup
    with no ORDER BY returned whichever row Postgres happened to find
    first, which was consistently the older, wrong one. Preferring an
    EXACT match avoids this whenever a correct exact alias already
    exists; falling back to case-insensitive ONLY when every case
    variant agrees on the same brand_id avoids ever silently picking an
    arbitrary side of a real conflict.

    In --staging mode, ALSO checks brand_aliases_staging (this run's own
    not-yet-verified resolutions) after the real cache — so a repeated
    brand string within one staging run doesn't ask the LLM to resolve it
    twice, without ever writing an unverified resolution into the real,
    shared brand_aliases cache (see the schema.ts comment on
    brandAliasesStaging for why: the whole point of staging is that a bad
    resolution here must be discardable by just never promoting it, not
    something that has to be hunted down and removed from the shared
    cache later — see services/ingest/CLAUDE.md's alias-cache-poisoning
    section for exactly that class of cleanup this is meant to avoid
    needing again)."""
    with conn.cursor() as cur:
        cur.execute("select brand_id from brand_aliases where raw_text = %s", (raw_text,))
        row = cur.fetchone()
        if row:
            return str(row[0])
        cur.execute(
            "select distinct brand_id from brand_aliases where lower(raw_text) = lower(%s)",
            (raw_text,),
        )
        rows = cur.fetchall()
        if len(rows) == 1:
            return str(rows[0][0])
        if len(rows) > 1:
            return None  # genuine conflict in the real cache — don't guess
        if staging:
            cur.execute("select brand_id from brand_aliases_staging where raw_text = %s", (raw_text,))
            row = cur.fetchone()
            if row:
                return str(row[0])
            cur.execute(
                "select distinct brand_id from brand_aliases_staging where lower(raw_text) = lower(%s)",
                (raw_text,),
            )
            rows = cur.fetchall()
            if len(rows) == 1:
                return str(rows[0][0])
        return None  # no match, or a genuine conflict — don't guess


def existing_brands(conn) -> list[tuple[str, str]]:
    with conn.cursor() as cur:
        cur.execute("select id, canonical_name from brands order by canonical_name")
        return [(str(bid), name) for bid, name in cur.fetchall()]


def build_brand_prompt(
    batch: list[str], existing: list[tuple[str, str]], examples: dict[str, list[str]] | None = None
) -> str:
    """`examples`: raw brand string -> product listings it came from (added
    2026-09-26 — with the brand string alone the model matched "MAKS" on a
    food preservative to the marker-pen brand "Макс (маркер)")."""
    lines = ["EXISTING BRANDS:"]
    for bid, name in existing:
        lines.append(f'- id="{bid}" name={name!r}')
    lines.append("")
    lines.append("NEW RAW BRAND STRINGS:")
    for raw in batch:
        shown = (examples or {}).get(raw, [])[:2]
        lines.append(f"{raw!r}" + (f"  (from: {'; '.join(repr(x[:60]) for x in shown)})" if shown else ""))
    return "\n".join(lines)


def _sanitize_id(value) -> str | None:
    """Real crash found live 2026-09-05: the model returned the literal
    STRING "null" for existing_brand_id (valid JSON per the response
    schema, but not the JSON null the prompt asked for) — that string is
    truthy in Python, so it reached the UUID-validation query unchanged
    and crashed the whole process with psycopg.errors.
    InvalidTextRepresentation instead of falling through to the
    name-based lookup-or-create path the code already has for a
    genuinely hallucinated id. Treat any non-UUID-shaped value the same
    way as a hallucinated id: None."""
    if not isinstance(value, str):
        return value
    value = value.strip()
    if len(value) == 36 and value.count("-") == 4:
        return value
    return None


def parse_brand_response(text: str) -> list[tuple[str, str | None, str | None, str | None]]:
    import json

    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    results = []
    for entry in payload["assignments"]:
        if entry.get("not_a_brand") is True:
            # (raw, None, None): callers skip it — no alias, no new brand
            results.append((_sanitize(entry["raw_text"]), None, None, None))
            continue
        results.append(
            (
                _sanitize(entry["raw_text"]),
                _sanitize_id(entry.get("existing_brand_id")),
                _sanitize(entry.get("canonical_name")),
                _sanitize(entry.get("canonical_name_en")),
            )
        )
    return results


def resolve_brand_id(conn, canonical_name: str, canonical_name_en: str | None = None) -> str:
    """Get-or-create by canonical_name, case-insensitively (module
    docstring point 1) — an existing "Камко" is reused for a resolved
    name of "камко" or "КАМКО" rather than minting a new row.

    Always writes to the real `brands` table, even in --staging mode —
    deliberately NOT staged itself. A brand row with zero silver_products
    (or silver_products_staging) rows pointing at it is inert clutter,
    trivially cleanable later (same shape as the orphaned-gold-products
    cleanup elsewhere in this pipeline), unlike a bad brand_ALIAS entry in
    the shared cache, which actively poisons every future lookup of that
    raw text — that asymmetry is why only the alias write is staged, not
    the brand row itself."""
    with conn.cursor() as cur:
        # canonical_name is Cyrillic since the 2026-09-28 naming pass, so a
        # model's Latin/English answer ("Gold", "Urban") must also match
        # canonical_name_en and the alias table — otherwise it mints a
        # duplicate of a brand that already exists under its Cyrillic name
        names = [n for n in (canonical_name, canonical_name_en) if n]
        cur.execute(
            """select id from brands where lower(canonical_name) = any(%s) or lower(canonical_name_en) = any(%s)
               union all select brand_id from brand_aliases where lower(raw_text) = any(%s) limit 1""",
            ([n.lower() for n in names],) * 3,
        )
        row = cur.fetchone()
        if row:
            # every brand gets a Cyrillic canonical_name + official English
            # canonical_name_en (2026-09-28 convention); fill a missing one
            if canonical_name_en:
                cur.execute(
                    "update brands set canonical_name_en = %s where id = %s and canonical_name_en is null",
                    (canonical_name_en, row[0]),
                )
            return str(row[0])
        cur.execute(
            "insert into brands (canonical_name, canonical_name_en) values (%s, %s) returning id",
            (canonical_name, canonical_name_en),
        )
        return str(cur.fetchone()[0])


def write_brand_alias(conn, brand_id: str, raw_text: str, staging: bool = False) -> None:
    """Cache raw_text -> brand_id, but only when raw_text spells the brand's
    own name (brand_rules.is_cacheable_alias). Short codes and partial words
    ("GR", "ВОДА", "ALOE VERA") are matched by the model each time instead:
    the cache has no chain or product context, so they mis-brand other rows."""
    if not is_cacheable_alias(conn, raw_text, brand_id):
        return
    table = "brand_aliases_staging" if staging else "brand_aliases"
    with conn.cursor() as cur:
        cur.execute(
            f"""
            insert into {table} (brand_id, raw_text, source_chain)
            values (%s, %s, null)
            on conflict (raw_text) do nothing
            """,
            (brand_id, raw_text),
        )


def insert_silver_product(
    conn,
    chain_id: str,
    raw_string: str,
    chain_sku: str | None,
    brand_id: str | None,
    brand_raw: str | None,
    variant: str | None,
    packaging: str | None,
    size_value,
    size_unit: str | None,
    unit_type: str | None,
    package_size: int,
    category_id: str | None,
    category_raw: str | None,
    canonical_name: str,
    created_by_provider: str | None,
    staging: bool = False,
    created_by: str | None = None,
    brand_status: str | None = None,
) -> str:
    # created_by None -> the stamp_row_actor() trigger fills it from the
    # connection's actor (db.connect()); promote_silver_staging.py passes
    # the staging row's own created_by through instead
    table = "silver_products_staging" if staging else "silver_products"
    with conn.cursor() as cur:
        cur.execute(
            f"""
            insert into {table}
              (chain_id, raw_string, chain_sku, brand_id, brand_raw, variant,
               packaging, size_value, size_unit, unit_type, package_size,
               category_id, category_raw, canonical_name, created_by_provider, created_by)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            on conflict (chain_id, raw_string)
            do update set raw_string = excluded.raw_string
            returning id
            """,
            (
                chain_id, raw_string, chain_sku, brand_id, brand_raw, variant,
                packaging, size_value, size_unit, unit_type, package_size,
                category_id, category_raw, canonical_name, created_by_provider, created_by,
            ),
        )
        row_id = str(cur.fetchone()[0])
        # ON CONFLICT DO UPDATE (a cheap no-op: raw_string set to its own
        # value) rather than DO NOTHING, on purpose — real gap found live
        # 2026-09-04 when a second concurrent run (different provider,
        # overlapping target snapshot) was about to start: DO NOTHING
        # returns no row on conflict, so backfill_price_observations()
        # below would silently never run for a row the OTHER process won
        # the race on, leaving its price_observations.silver_product_id
        # permanently null even though the silver_products row exists.
        # DO UPDATE always returns a row (existing or new) so backfill
        # always fires regardless of which process actually inserted it.
        # silver_products_staging has no brand_status column — the real
        # table's default ('undetermined') applies on promotion there.
        if brand_status and not staging:
            cur.execute(
                "update silver_products set brand_status = %s where id = %s and brand_status = 'undetermined'",
                (brand_status, row_id),
            )
        return row_id


def backfill_price_observations(conn, chain_id: str, raw_string: str, silver_product_id: str) -> int:
    with conn.cursor() as cur:
        cur.execute(
            """
            update price_observations po
            set silver_product_id = %s
            from stores s
            where s.id = po.store_id and s.chain_id = %s and po.raw_string = %s
            """,
            (silver_product_id, chain_id, raw_string),
        )
        return cur.rowcount


def run(
    chains: list[str],
    provider: str,
    like: str | None = None,
    dry_run: bool = False,
    shard_index: int | None = None,
    shard_count: int | None = None,
    staging: bool = False,
) -> None:
    caller = _PROVIDERS[provider]
    with db.connect(provider) as conn:
        targets = target_rows(conn, chains, like, shard_index, shard_count, staging=staging)
        if staging:
            print("--staging: writing to silver_products_staging / brand_aliases_staging, "
                  "NOT the real tables — run promote_silver_staging.py once this looks good")
        print(f"{len(targets)} distinct (chain, raw_string) row(s) targeted")
        if not targets:
            return

        main_categories = load_main_categories(conn)
        out_of_scope = out_of_scope_main_ids(conn)  # non-food: department only, see categorize.OUT_OF_SCOPE_MAIN_CATEGORIES
        existing_brands_cache = existing_brands(conn)

        chunks = list(_chunks(targets, CHUNK_SIZE))
        print(f"{len(chunks)} chunk(s) of up to {CHUNK_SIZE} row(s) each")

        total_processed = total_po = 0
        for i, chunk in enumerate(chunks):
            chunk_by_id = {aid: (cid, slug, raw, sku, cat_raw) for aid, cid, slug, raw, sku, cat_raw in chunk}
            extract_batch = [(aid, raw) for aid, _, _, raw, _, _ in chunk]

            # --- extract brand + packaging + variant for this chunk ---
            extract_prompt = build_extract_prompt(extract_batch)
            if dry_run:
                print(f"\n--- chunk {i + 1}/{len(chunks)} extract request ({len(chunk)} items) ---")
                print(extract_prompt)
                continue
            print(f"chunk {i + 1}/{len(chunks)}: extract ({len(chunk)} items) -> {provider}...")
            extracted: dict[str, tuple[str | None, str | None, str | None]] = {}
            try:
                results = parse_extract_response(caller(extract_prompt, _EXTRACT_SYSTEM_PROMPT))
                ids_in_batch = {aid for aid, _ in extract_batch}
                for aid, brand, packaging, variant in results:
                    if aid in ids_in_batch:
                        extracted[aid] = (brand, packaging, variant)
            except Exception as e:  # noqa: BLE001
                # extraction failed outright — skip the WHOLE chunk (don't
                # insert with guaranteed-empty brand/variant data); nothing
                # committed for it, so a re-run picks it back up via
                # already_done_pairs()/target_rows().
                print(f"  extract FAILED, skipping this chunk entirely: {e}")
                continue

            # --- resolve brand strings seen in THIS chunk (case-insensitive lookup-first, cluster on miss) ---
            raw_brands = {b for b, _, _ in extracted.values() if b}
            unresolved = [b for b in raw_brands if known_brand_id(conn, b, staging=staging) is None]
            not_brand_strings: set[str] = set()
            if unresolved:
                print(f"  brand-resolve ({len(unresolved)} new string(s)) -> {provider}...")
                raw_by_id = dict(extract_batch)
                brand_examples: dict[str, list[str]] = {}
                for aid, (brand, _, _) in extracted.items():
                    if brand and aid in raw_by_id:
                        brand_examples.setdefault(brand, []).append(raw_by_id[aid])
                for batch in _chunks(unresolved, BRAND_CHUNK):
                    try:
                        # trimmed to this batch's own strings — see the
                        # identical fix/reasoning on the classify call
                        # below (existing_brands_cache is unbounded, ~2,980
                        # brands unfiltered was the actual root cause of
                        # the Groq 413s, bigger than the category list).
                        # The hallucinated-id guard below re-checks against
                        # the real `brands` table directly (a DB query, not
                        # a pre-loaded Python set), so trimming what's
                        # SHOWN in the prompt doesn't weaken that check at
                        # all.
                        trimmed_brands = trim_existing(batch, existing_brands_cache)
                        results = parse_brand_response(
                            caller(build_brand_prompt(batch, trimmed_brands, brand_examples), _BRAND_SYSTEM_PROMPT)
                        )
                        for raw_text, existing_brand_id, canonical_name, canonical_name_en in results:
                            if existing_brand_id:
                                with conn.cursor() as cur:
                                    cur.execute("select id from brands where id = %s", (existing_brand_id,))
                                    if not cur.fetchone():
                                        existing_brand_id = None  # hallucinated id — fall through to name-based
                            if not existing_brand_id and (not canonical_name or is_blocked_brand_name(canonical_name)):
                                not_brand_strings.add(raw_text)
                                continue  # not a brand (SKU code, generic word) — leave unbranded
                            brand_id = existing_brand_id or resolve_brand_id(conn, canonical_name, canonical_name_en)
                            write_brand_alias(conn, brand_id, raw_text, staging=staging)
                        conn.commit()
                    except Exception as e:  # noqa: BLE001
                        # non-fatal — these brand strings just stay
                        # unresolved for this chunk's insert (brand_raw is
                        # still kept), not worth losing the whole chunk
                        # over. Covers the whole per-entry loop, not just
                        # the LLM call itself — a real crash found live
                        # 2026-09-05 (psycopg.errors.
                        # InvalidTextRepresentation from a malformed
                        # existing_brand_id) happened in this per-entry
                        # code, outside what used to be the only guarded
                        # region, and took down the entire multi-hour run.
                        conn.rollback()
                        print(f"  brand-resolve FAILED, leaving these unresolved: {e}")
                        continue
                existing_brands_cache = existing_brands(conn)  # refresh so later chunks see new brands

            # --- FRESH classification for this chunk (never inherited — module docstring point 2) ---
            # Two-stage (main department -> subcategory within it) since
            # 2026-09-24 — the old single flat pass fuzzy-trimmed all ~1,614
            # subcategories to 60 and routinely excluded the correct one
            # (trousers -> "Kids Sand Toy", whisky -> "semi-finished bread"
            # in a real spot-check of this script's own output). See
            # categorize.classify_products_two_stage()'s docstring. That
            # function validates every id against the real category set
            # itself, so a hallucinated id still can't reach the insert.
            classify_batch = [(aid, chunk_by_id[aid][2], None) for aid in chunk_by_id]
            classified: dict[str, str | None] = {}
            try:
                classified = classify_products_two_stage(conn, caller, classify_batch, main_categories, out_of_scope)
            except Exception as e:  # noqa: BLE001
                # non-fatal — this chunk's rows just insert with no
                # category rather than losing the extraction work already
                # done for them.
                print(f"  classify FAILED, this chunk's rows will have no category: {e}")

            # --- insert silver_products, backfill price_observations ---
            # commits per-row (not once for the whole chunk) on purpose:
            # a failed statement aborts the whole Postgres transaction
            # until rolled back, so a per-row try/except that rolled back
            # a chunk-wide transaction would silently discard every
            # earlier row already inserted in this same chunk. Per-row
            # commit means one bad row's rollback only ever undoes that
            # row's own (nothing-yet-committed) statements.
            for aid, (chain_id, slug, raw, chain_sku, category_raw) in chunk_by_id.items():
                try:
                    brand_raw, packaging, variant = extracted.get(aid, (None, None, None))
                    brand_id = known_brand_id(conn, brand_raw, staging=staging) if brand_raw else None
                    brand_id = apply_brand_rules(conn, raw, brand_id)
                    # brand_status (see BrandMatchStatusEnum): matched when a
                    # brand resolved; unbranded when the model answered for
                    # this row and said there is no brand (no brand string, or
                    # one the resolve step judged not-a-brand); otherwise left
                    # undetermined for a later pass — never guessed.
                    if brand_id:
                        brand_status = "matched"
                    elif aid in extracted and (not brand_raw or brand_raw in not_brand_strings):
                        brand_status = "unbranded"
                    else:
                        brand_status = "undetermined"
                    category_id = classified.get(aid)
                    parsed = normalize.parse_size(raw)
                    size_value = parsed.value if parsed else None
                    size_unit = parsed.unit if parsed else None
                    unit_type = parsed.unit_type if parsed else None
                    package_size = parsed.package_count if parsed and parsed.package_count else 1
                    brand_name = None
                    if brand_id:
                        with conn.cursor() as cur:
                            cur.execute("select canonical_name from brands where id = %s", (brand_id,))
                            row = cur.fetchone()
                            brand_name = row[0] if row else None
                    canonical_name = build_canonical_name(
                        brand_name, variant, packaging, size_value, size_unit, package_size,
                        raw_string=raw, brand_words=[brand_raw or ""],
                    )
                    silver_id = insert_silver_product(
                        conn, chain_id, raw, chain_sku, brand_id, brand_raw, variant,
                        packaging, size_value, size_unit, unit_type, package_size,
                        category_id, category_raw, canonical_name, provider,
                        staging=staging, brand_status=brand_status,
                    )
                    total_processed += 1
                    # price_observations linkage happens only on promotion
                    # for a staging row — see promote_silver_staging.py.
                    # Linking it now would make unverified staging data
                    # visible through the real silver_product_id join
                    # before the grounding audit ever looks at it.
                    if not staging:
                        total_po += backfill_price_observations(conn, chain_id, raw, silver_id)
                    conn.commit()
                except Exception as e:  # noqa: BLE001
                    # one malformed row (e.g. a value too long for a
                    # column) shouldn't take down the whole run — skip it,
                    # a re-run picks it back up since nothing committed
                    # for it (already_done_pairs() only excludes rows
                    # that made it into silver_products).
                    conn.rollback()
                    print(f"  insert FAILED for {raw!r}, skipping this row: {e}")
            print(
                f"  chunk {i + 1}/{len(chunks)} done — {total_processed} processed, "
                f"{total_po} price_observations backfilled so far"
            )

        print(f"done — {total_processed} silver_products row(s) processed, {total_po} price_observations row(s) backfilled")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--chains", required=True, help="comma-separated chain slugs, e.g. vero,kam")
    parser.add_argument("--like", help="only process raw_strings containing this substring")
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    parser.add_argument("--dry-run", action="store_true", help="print prompts, no API calls or writes")
    parser.add_argument(
        "--shard-index", type=int, help="0-based shard to process (with --shard-count) — for running "
        "multiple providers concurrently over disjoint slices of the same target pool"
    )
    parser.add_argument("--shard-count", type=int, help="total number of shards")
    parser.add_argument(
        "--staging", action="store_true",
        help="write to silver_products_staging/brand_aliases_staging instead of the real "
        "tables — no price_observations linkage either. Run promote_silver_staging.py "
        "--apply once a grounding-audit pass on the staged rows looks clean."
    )
    args = parser.parse_args()
    if (args.shard_index is None) != (args.shard_count is None):
        parser.error("--shard-index and --shard-count must be given together")
    run(
        args.chains.split(","), args.provider, args.like, args.dry_run,
        args.shard_index, args.shard_count, staging=args.staging,
    )
