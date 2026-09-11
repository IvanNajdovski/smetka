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
"""

import argparse
import hashlib

import db
from build_catalog import (
    _EXTRACT_SYSTEM_PROMPT,
    _PACKAGING_LABEL_MK,
    _sanitize,
    build_canonical_name,
    build_extract_prompt,
    parse_extract_response,
)
from categorize import (
    _CLASSIFY_SYSTEM_PROMPT,
    build_classify_prompt,
    load_subcategories,
    parse_classify_response,
)
from llm_match import _PROVIDERS, _chunks
import normalize

CHUNK_SIZE = 100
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

Respond ONLY with JSON:
{"assignments": [
  {"raw_text": "...", "existing_brand_id": "..." or null,
   "canonical_name": "..." (the brand's real, properly-cased canonical
   name — required whether matched or new, so a new brand can be created
   with a clean name even when existing_brand_id is set to confirm which
   existing brand it refers to)}
]}
Every input raw_text must appear exactly once in the output.
"""


def already_done_pairs(conn, chains: list[str]) -> set[tuple[str, str]]:
    """{(chain_id, raw_string), ...} already in silver_products — the
    unique index on (chain_id, raw_string) is the natural "done" check
    here, no separate marker column needed (unlike build_catalog.py,
    which had to check price_observations.catalog_product_id since
    catalog_products itself doesn't carry chain_id)."""
    with conn.cursor() as cur:
        cur.execute(
            """
            select sp.chain_id, sp.raw_string
            from silver_products sp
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
) -> list[tuple[str, str, str, str, str | None, str | None]]:
    """[(alias_id, chain_id, chain_slug, raw_string, chain_sku,
    category_raw), ...] — one row per distinct (chain, raw_string).
    category_raw is products.category via the OLD pipeline's own
    product_aliases -> products link, purely as an audit-trail
    passthrough (never the assigned category — see module docstring)."""
    done = already_done_pairs(conn, chains)
    sql = """
        select pa.id, pa.chain_id, c.slug, pa.raw_string, pa.chain_sku, p.category
        from product_aliases pa
        join chains c on c.id = pa.chain_id
        join products p on p.id = pa.product_id
        where c.slug = any(%s)
    """
    params: list = [chains]
    if like:
        sql += " and pa.raw_string ilike %s"
        params.append(f"%{like}%")
    sql += " order by pa.raw_string"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return [
            (str(aid), str(cid), slug, raw, sku, category_raw)
            for aid, cid, slug, raw, sku, category_raw in cur.fetchall()
            if (str(cid), raw) not in done
            and (shard_count is None or _in_shard(str(cid), raw, shard_index, shard_count))
        ]


def known_brand_id(conn, raw_text: str) -> str | None:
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
    arbitrary side of a real conflict."""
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
        return None  # no match, or a genuine conflict — don't guess


def existing_brands(conn) -> list[tuple[str, str]]:
    with conn.cursor() as cur:
        cur.execute("select id, canonical_name from brands order by canonical_name")
        return [(str(bid), name) for bid, name in cur.fetchall()]


def build_brand_prompt(batch: list[str], existing: list[tuple[str, str]]) -> str:
    lines = ["EXISTING BRANDS:"]
    for bid, name in existing:
        lines.append(f'- id="{bid}" name={name!r}')
    lines.append("")
    lines.append("NEW RAW BRAND STRINGS:")
    for raw in batch:
        lines.append(f"{raw!r}")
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


def parse_brand_response(text: str) -> list[tuple[str, str | None, str]]:
    import json

    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    results = []
    for entry in payload["assignments"]:
        results.append(
            (
                _sanitize(entry["raw_text"]),
                _sanitize_id(entry.get("existing_brand_id")),
                _sanitize(entry["canonical_name"]),
            )
        )
    return results


def resolve_brand_id(conn, canonical_name: str) -> str:
    """Get-or-create by canonical_name, case-insensitively (module
    docstring point 1) — an existing "Камко" is reused for a resolved
    name of "камко" or "КАМКО" rather than minting a new row."""
    with conn.cursor() as cur:
        cur.execute("select id from brands where lower(canonical_name) = lower(%s)", (canonical_name,))
        row = cur.fetchone()
        if row:
            return str(row[0])
        cur.execute(
            "insert into brands (canonical_name) values (%s) returning id",
            (canonical_name,),
        )
        return str(cur.fetchone()[0])


def write_brand_alias(conn, brand_id: str, raw_text: str) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            insert into brand_aliases (brand_id, raw_text, source_chain)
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
) -> str:
    with conn.cursor() as cur:
        cur.execute(
            """
            insert into silver_products
              (chain_id, raw_string, chain_sku, brand_id, brand_raw, variant,
               packaging, size_value, size_unit, unit_type, package_size,
               category_id, category_raw, canonical_name)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            on conflict (chain_id, raw_string)
            do update set raw_string = excluded.raw_string
            returning id
            """,
            (
                chain_id, raw_string, chain_sku, brand_id, brand_raw, variant,
                packaging, size_value, size_unit, unit_type, package_size,
                category_id, category_raw, canonical_name,
            ),
        )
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
        return str(cur.fetchone()[0])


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
) -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        targets = target_rows(conn, chains, like, shard_index, shard_count)
        print(f"{len(targets)} distinct (chain, raw_string) row(s) targeted")
        if not targets:
            return

        existing_subs = load_subcategories(conn)
        valid_category_ids = {str(cid) for cid, _ in existing_subs}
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
            unresolved = [b for b in raw_brands if known_brand_id(conn, b) is None]
            if unresolved:
                print(f"  brand-resolve ({len(unresolved)} new string(s)) -> {provider}...")
                for batch in _chunks(unresolved, BRAND_CHUNK):
                    try:
                        results = parse_brand_response(
                            caller(build_brand_prompt(batch, existing_brands_cache), _BRAND_SYSTEM_PROMPT)
                        )
                        for raw_text, existing_brand_id, canonical_name in results:
                            if existing_brand_id:
                                with conn.cursor() as cur:
                                    cur.execute("select id from brands where id = %s", (existing_brand_id,))
                                    if not cur.fetchone():
                                        existing_brand_id = None  # hallucinated id — fall through to name-based
                            brand_id = existing_brand_id or resolve_brand_id(conn, canonical_name)
                            write_brand_alias(conn, brand_id, raw_text)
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
            classify_batch = [(aid, chunk_by_id[aid][2], None) for aid in chunk_by_id]
            classified: dict[str, str | None] = {}
            try:
                results = parse_classify_response(
                    caller(build_classify_prompt(classify_batch, existing_subs), _CLASSIFY_SYSTEM_PROMPT)
                )
                ids_in_batch = {aid for aid, _, _ in classify_batch}
                for aid, category_id in results:
                    if aid not in ids_in_batch:
                        continue  # hallucinated id not in this batch — skip, don't guess
                    if category_id is not None and category_id not in valid_category_ids:
                        # never trust an LLM-provided id blindly — same
                        # ForeignKeyViolation-class bug build_catalog.py hit
                        # live 2026-09-04. Treat it as "no fit" instead.
                        category_id = None
                    classified[aid] = category_id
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
                    brand_id = known_brand_id(conn, brand_raw) if brand_raw else None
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
                        brand_name, variant, packaging, size_value, size_unit, package_size
                    )
                    silver_id = insert_silver_product(
                        conn, chain_id, raw, chain_sku, brand_id, brand_raw, variant,
                        packaging, size_value, size_unit, unit_type, package_size,
                        category_id, category_raw, canonical_name,
                    )
                    total_processed += 1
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
    args = parser.parse_args()
    if (args.shard_index is None) != (args.shard_count is None):
        parser.error("--shard-index and --shard-count must be given together")
    run(args.chains.split(","), args.provider, args.like, args.dry_run, args.shard_index, args.shard_count)
