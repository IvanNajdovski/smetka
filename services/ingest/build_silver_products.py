#!/usr/bin/env python3
"""
Silver layer: one silver_products row per (chain_id, raw_string), with brand,
variant, packaging, size, a freshly classified category and a Macedonian
canonical_name. No cross-chain matching here; that's gold
(build_gold_products.py).

Per chunk of CHUNK_SIZE rows: extract (build_catalog's prompt) -> resolve
new brand strings -> two-stage classify -> insert + link the listing (raw_products),
committed before the next chunk, so a crash or quota wall loses at most one
chunk. already_done_pairs() makes re-runs resume.

- Brand lookup prefers an exact alias and falls back to case-insensitive
  only when every case variant agrees.
- Category is always classified from raw_string, never inherited.

Run:
    uv run build_silver_products.py --chains vero,kam --dry-run
    uv run build_silver_products.py --chains vero,kam --like "скопско"
    uv run build_silver_products.py --chains vero,kam

New chains go through staging first (no listing link, aliases in
brand_aliases_staging), then promote_silver_staging.py:
    uv run build_silver_products.py --chains newchain --staging
    uv run promote_silver_staging.py --chains newchain          # report only
    uv run promote_silver_staging.py --chains newchain --apply
"""

import argparse
import hashlib
import json
from datetime import date
from pathlib import Path

import db
from price_store import SOLD_AT_COMPARED_STORE
from brand_rules import apply_brand_rules, is_blocked_brand_name, is_cacheable_alias, rule_drops_brand
from build_catalog import (
    LATIN_TEXT_CHAINS,
    _EXTRACT_SYSTEM_PROMPT,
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
from grower_names import strip_grower
from llm_match import _PROVIDERS, DailyQuotaExhausted, _chunks
import normalize

# Extract output is roughly fixed per item, so big chunks truncate at
# max_tokens (finish_reason="length"). Bisected on the current, longer
# extract prompt: 20 truncated, 15 didn't. Re-check if the prompt grows.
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
    """{(chain_id, raw_string)} already in silver_products, plus those in
    silver_products_staging for a --staging run. A staging run must skip
    real silver rows too: without that it re-extracted every Vero name
    (41,862 targeted for 2,487 missing) and spent a day's quota on rows
    silver already had (2026-11-11)."""
    tables = ["silver_products"] + (["silver_products_staging"] if staging else [])
    done: set[tuple[str, str]] = set()
    with conn.cursor() as cur:
        for table in tables:
            cur.execute(
                f"""
                select sp.chain_id, sp.raw_string
                from {table} sp
                join chains c on c.id = sp.chain_id
                where c.slug = any(%s)
                """,
                (chains,),
            )
            done |= {(str(cid), raw) for cid, raw in cur.fetchall()}
    return done


def _in_shard(chain_id: str, raw: str, shard_index: int, shard_count: int) -> bool:
    """Stable hash partition, so concurrent runs split one pool with no
    overlap."""
    digest = hashlib.md5(f"{chain_id}:{raw}".encode()).hexdigest()
    return int(digest, 16) % shard_count == shard_index


# Zegin types Macedonian in Latin with YUSCII stand-ins ("MAJ^INA DU[ICA
# filter ~aj"); decoded to Latin letters, since the rest of its text is Latin
_YUSCII_LATIN = str.maketrans({"^": "Č", "~": "č", "[": "Š", "{": "š", "@": "Ž", "`": "ž",
                               "]": "Ć", "}": "ć", "\\": "Đ", "|": "đ"})


def product_text(slug: str, raw: str, description: str | None) -> str:
    """The text the models and parsers read for a listing; raw_string stays
    the key. Zegin's name column is cut at ~18 characters with no size
    ("WELEDA skin food"); its description column holds the full name
    ("WELEDA skin food krem LIGHT 75ml"), so silver reads that. A grower's
    name on fresh produce is left out (grower_names.py)."""
    if slug == "zegin":
        # since 2026-10-28 the parser keys Zegin on the description itself,
        # so raw is usually that text already; decode it either way
        text = description if description and len(description) > len(raw) else raw
        return text.translate(_YUSCII_LATIN)
    return strip_grower(raw)


def target_rows(
    conn,
    chains: list[str],
    like: str | None = None,
    shard_index: int | None = None,
    shard_count: int | None = None,
    staging: bool = False,
    since=None,
    min_days: int | None = None,
    first_seen_since=None,
) -> list[tuple[str, str, str, str, str | None, str | None, str]]:
    """[(alias_id, chain_id, chain_slug, raw_string, chain_sku,
    category_raw, text)], one per distinct (chain, raw_string) in
    raw_products not yet done. alias_id is a short sequential id the
    model echoes back (cheaper than a UUID); chain_sku and category_raw are
    always None now; text is product_text(). min_days keeps listings seen on
    at least that many days: dm's OCR misreads a name differently from day
    to day, and a one-day reading is usually a misread. Only days with a
    new set of archived files count (revision_days()): an unchanged flyer
    OCRs to the same misreadings every day. A name printed in the chain's
    own page text (printed_names()) is exact, not a reading, and needs no
    second day (2026-11-15: dm's 1 kg espresso waited a week on one flyer)."""
    done = already_done_pairs(conn, chains, staging=staging)
    sql = """
        select r.chain_id, c.slug, r.raw_string, r.description
        from raw_products r
        join chains c on c.id = r.chain_id
        where c.slug = any(%s) and """ + SOLD_AT_COMPARED_STORE + """
    """
    params: list = [chains]
    if min_days:
        sql += """ and (r.id in (
            select v.raw_product_id from price_observations_v v join stores s2 on s2.id = v.store_id
            join chains c2 on c2.id = s2.chain_id where c2.slug = any(%s)
              and (v.observed_on at time zone 'Europe/Skopje')::date = any(%s::date[])
            group by 1 having count(distinct v.observed_on) >= %s)
            or r.raw_string = any(%s))"""
        params += [chains, sorted(revision_days(chains)), min_days, sorted(printed_names(chains))]
    if like:
        sql += " and r.raw_string ilike %s"
        params.append(f"%{like}%")
    if since:
        # the daily new-listings step (new_listings.py): listings seen since
        # that day, not a chain's whole history
        sql += " and r.last_seen >= %s"
        params.append(since)
    if first_seen_since:
        # new_listings.py's window: listings first seen lately, newest first,
        # so a day's quota goes to new products before older ones
        sql += " and r.first_seen >= %s"
        params.append(first_seen_since)
        sql += " order by r.first_seen desc, r.chain_id, r.raw_string"
    else:
        sql += " order by r.chain_id, r.raw_string"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        filtered = [
            (str(cid), slug, raw, desc)
            for cid, slug, raw, desc in cur.fetchall()
            if (str(cid), raw) not in done
            and (shard_count is None or _in_shard(str(cid), raw, shard_index, shard_count))
        ]
        return [(str(i), cid, slug, raw, None, None, product_text(slug, raw, desc))
                for i, (cid, slug, raw, desc) in enumerate(filtered)]


def printed_names(chains: list[str], days: int = 14, manifests: Path | None = None) -> set[str]:
    """Product names printed in dm.mk's archived page text (the `text&`
    files, parsers/dm_text.py) over the last `days` manifests: parsers/dm_mk
    puts these exact names on rows, so they aren't OCR readings."""
    if "dm_mk" not in chains:
        return set()
    if manifests is None:
        import archiver
        manifests = archiver.MANIFESTS
    from parse import load_blob
    from parsers import dm_text
    names: set[str] = set()
    seen: set[str] = set()
    for path in sorted(manifests.glob("*.json"))[-days:]:
        files = (json.loads(path.read_text()).get("chains", {}).get("dm_mk") or {}).get("files") or []
        for f in files:
            if not f.get("label", "").startswith("text&") or f.get("sha256") in seen:
                continue
            seen.add(f["sha256"])
            for text in dm_text.page_texts([load_blob(f["sha256"])]).values():
                if text:
                    page = dm_text.PageText(text)
                    names |= set(page.names) | set(page.by_sku.values())
    return names


def revision_days(chains: list[str], manifests: Path | None = None) -> set[date]:
    """First day of each distinct set of archived files of these chains (one
    set per chain per day, from the archive manifests). dm re-publishes the
    same flyer for days (2026-11-02..04: the same 353 images), and the
    same image always OCRs to the same text, so a repeat day is no second
    reading. A set that comes back later counts once."""
    if manifests is None:
        import archiver  # heavy (every adapter); only min_days runs need it
        manifests = archiver.MANIFESTS
    seen: set[tuple[str, frozenset]] = set()
    days: set[date] = set()
    for path in sorted(manifests.glob("*.json")):
        by_chain = json.loads(path.read_text()).get("chains", {})
        for slug in chains:
            files = (by_chain.get(slug) or {}).get("files") or []
            # dm's text files (spreads.json, label "text&...") aren't readings
            key = (slug, frozenset(f["sha256"] for f in files
                                   if f.get("sha256") and not f.get("label", "").startswith("text&")))
            if key[1] and key not in seen:
                seen.add(key)
                days.add(date.fromisoformat(path.stem))
    return days


def known_brand_id(conn, raw_text: str, staging: bool = False) -> str | None:
    """Exact alias match first; case-insensitive only when every case
    variant points at the same brand (old data has conflicting variants).
    In --staging mode, also checks brand_aliases_staging after the real
    cache, so a run doesn't re-ask the model for a string it just resolved,
    without writing unverified aliases to the shared cache."""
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
    """`examples`: raw brand string -> listings it came from, so the model
    judges the brand by its product ("MAKS" on a preservative isn't the
    marker-pen brand)."""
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
    """Treat anything that isn't UUID-shaped (the model sometimes sends the
    string "null") as no id, so it falls through to name-based lookup."""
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
    """Get-or-create a brand, case-insensitively. Always writes the real
    `brands` table, even in --staging mode: an unused brand row is harmless,
    unlike a bad alias in the shared cache."""
    with conn.cursor() as cur:
        # canonical_name is Cyrillic, so a Latin answer must also match
        # canonical_name_en and aliases, or it mints a duplicate
        names = [n for n in (canonical_name, canonical_name_en) if n]
        cur.execute(
            """select id from brands where lower(canonical_name) = any(%s) or lower(canonical_name_en) = any(%s)
               union all select brand_id from brand_aliases where lower(raw_text) = any(%s) limit 1""",
            ([n.lower() for n in names],) * 3,
        )
        row = cur.fetchone()
        if row:
            # fill a missing official English name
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


def listing_codes(conn, chain_id: str, raw_string: str) -> tuple[str | None, str | None]:
    """(barcode, chain_sku) from the listing's latest price observation that
    has them (migration 0045; only chains that publish them, e.g. Montenegro)."""
    with conn.cursor() as cur:
        cur.execute(
            """
            select barcode, chain_sku from raw_products
            where chain_id = %s and raw_string = %s and (barcode is not null or chain_sku is not null)
            """,
            (chain_id, raw_string),
        )
        row = cur.fetchone()
    return (row[0], row[1]) if row else (None, None)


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
    barcode, obs_sku = listing_codes(conn, chain_id, raw_string)
    chain_sku = chain_sku or obs_sku
    with conn.cursor() as cur:
        # (chain_id, chain_sku) is unique on silver: a chain that renames a
        # listing but keeps its code would collide, so the code goes only on
        # the first row that claims it
        if chain_sku and not staging:
            cur.execute("select 1 from silver_products where chain_id = %s and chain_sku = %s and raw_string <> %s",
                        (chain_id, chain_sku, raw_string))
            if cur.fetchone():
                chain_sku = None
        cur.execute(
            f"""
            insert into {table}
              (chain_id, raw_string, chain_sku, barcode, brand_id, brand_raw, variant,
               packaging, size_value, size_unit, unit_type, package_size,
               category_id, category_raw, canonical_name, created_by_provider, created_by)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            on conflict (chain_id, raw_string)
            do update set raw_string = excluded.raw_string
            returning id
            """,
            (
                chain_id, raw_string, chain_sku, barcode, brand_id, brand_raw, variant,
                packaging, size_value, size_unit, unit_type, package_size,
                category_id, category_raw, canonical_name, created_by_provider, created_by,
            ),
        )
        row_id = str(cur.fetchone()[0])
        # DO UPDATE (a no-op), not DO NOTHING: it always returns the id, so
        # the listing still gets linked when a concurrent run inserted
        # the row first. Staging has no brand_status column.
        if brand_status and not staging:
            cur.execute(
                "update silver_products set brand_status = %s where id = %s and brand_status = 'undetermined'",
                (brand_status, row_id),
            )
        return row_id


def link_raw_product(conn, chain_id: str, raw_string: str, silver_product_id: str) -> int:
    """Links the listing (raw_products) to its silver row: every price of the
    listing, past and future, follows it."""
    with conn.cursor() as cur:
        cur.execute(
            "update raw_products set silver_product_id = %s where chain_id = %s and raw_string = %s",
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
    since=None,
    min_days: int | None = None,
    first_seen_since=None,
    limit: int | None = None,
) -> None:
    caller = _PROVIDERS[provider]
    with db.connect(provider) as conn:
        targets = target_rows(conn, chains, like, shard_index, shard_count, staging=staging, since=since,
                              min_days=min_days, first_seen_since=first_seen_since)
        if staging:
            print("--staging: writing to silver_products_staging / brand_aliases_staging, "
                  "NOT the real tables — run promote_silver_staging.py once this looks good")
        if limit is not None and len(targets) > limit:
            print(f"--limit {limit}: {len(targets) - limit} row(s) left for a later run")
            targets = targets[:limit]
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
            chunk_by_id = {aid: (cid, slug, raw, sku, cat_raw) for aid, cid, slug, raw, sku, cat_raw, _ in chunk}
            text_by_id = {aid: text for aid, *_, text in chunk}
            extract_batch = [(aid, text) for aid, *_, text in chunk]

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
            except DailyQuotaExhausted:
                raise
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
                        # show only brands relevant to this batch (the full
                        # list caused 413s); the id check below queries
                        # `brands` directly, so trimming doesn't weaken it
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
                    except DailyQuotaExhausted:
                        conn.rollback()
                        raise
                    except Exception as e:  # noqa: BLE001
                        # non-fatal: these strings stay unresolved
                        # (brand_raw is kept); covers the whole per-entry loop
                        conn.rollback()
                        print(f"  brand-resolve FAILED, leaving these unresolved: {e}")
                        continue
                existing_brands_cache = existing_brands(conn)  # refresh so later chunks see new brands

            # --- classify this chunk (two-stage; validates ids itself) ---
            classify_batch = [(aid, text_by_id[aid], None) for aid in chunk_by_id]
            classified: dict[str, str | None] = {}
            try:
                classified = classify_products_two_stage(conn, caller, classify_batch, main_categories, out_of_scope)
            except DailyQuotaExhausted:
                raise
            except Exception as e:  # noqa: BLE001
                # non-fatal — this chunk's rows just insert with no
                # category rather than losing the extraction work already
                # done for them.
                print(f"  classify FAILED, this chunk's rows will have no category: {e}")

            # --- insert silver_products, link the listings ---
            # commit per row: a failed statement aborts the transaction, and a
            # chunk-wide rollback would discard the rows before it
            for aid, (chain_id, slug, raw, chain_sku, category_raw) in chunk_by_id.items():
                try:
                    brand_raw, packaging, variant = extracted.get(aid, (None, None, None))
                    brand_id = known_brand_id(conn, brand_raw, staging=staging) if brand_raw else None
                    text = text_by_id[aid]
                    resolved, brand_id = brand_id, apply_brand_rules(conn, text, brand_id)
                    # brand_status (see BrandMatchStatusEnum): matched when a
                    # brand resolved; unbranded when the model answered for
                    # this row and said there is no brand (no brand string, or
                    # one the resolve step judged not-a-brand); otherwise left
                    # undetermined for a later pass — never guessed.
                    if brand_id:
                        brand_status = "matched"
                    elif rule_drops_brand(resolved, brand_id) or (
                            aid in extracted and (not brand_raw or brand_raw in not_brand_strings)):
                        brand_status = "unbranded"
                    else:
                        brand_status = "undetermined"
                    category_id = classified.get(aid)
                    parsed = normalize.parse_size(text)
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
                        raw_string=text, brand_words=[brand_raw or ""], keep_latin=slug in LATIN_TEXT_CHAINS,
                    )
                    silver_id = insert_silver_product(
                        conn, chain_id, raw, chain_sku, brand_id, brand_raw, variant,
                        packaging, size_value, size_unit, unit_type, package_size,
                        category_id, category_raw, canonical_name, provider,
                        staging=staging, brand_status=brand_status,
                    )
                    total_processed += 1
                    # staging rows get linked only on promotion
                    if not staging:
                        total_po += link_raw_product(conn, chain_id, raw, silver_id)
                    conn.commit()
                except Exception as e:  # noqa: BLE001
                    # skip one bad row; a re-run picks it up
                    conn.rollback()
                    print(f"  insert FAILED for {raw!r}, skipping this row: {e}")
            print(
                f"  chunk {i + 1}/{len(chunks)} done — {total_processed} processed, "
                f"{total_po} listings linked so far"
            )

        print(f"done — {total_processed} silver_products row(s) processed, {total_po} listing(s) linked")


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
        "tables — no listing linkage either. Run promote_silver_staging.py "
        "--apply once a grounding-audit pass on the staged rows looks clean."
    )
    parser.add_argument("--min-days", type=int, help="only listings seen on at least this many days (dm: skips one-day OCR misreads)")
    parser.add_argument("--limit", type=int, help="process at most this many rows (a backlog run, e.g. a new chain's "
                        "staging, that must leave the day's quota for new_listings.py)")
    args = parser.parse_args()
    if (args.shard_index is None) != (args.shard_count is None):
        parser.error("--shard-index and --shard-count must be given together")
    import run_log  # a run by hand gets a silver run of its own (the Runs page)

    with run_log.manual_run("silver", enabled=not args.dry_run):
        try:
            run(
                args.chains.split(","), args.provider, args.like, args.dry_run,
                args.shard_index, args.shard_count, staging=args.staging, min_days=args.min_days,
                limit=args.limit,
            )
        except DailyQuotaExhausted as e:
            # every committed row stays; a re-run after the reset picks up the rest
            raise SystemExit(f"stopped: {e}")
