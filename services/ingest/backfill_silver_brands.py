"""Backfills `silver_products.brandId` for rows that have none — real gap
found 2026-09-23, checking brand quality right after the category backfill:
30,607 / 82,408 rows (37.1%) have no `brandId`, split into two very
different repair costs:

- **1,610 rows already have `brandRaw` set** (extraction succeeded at
  insert time) but were never resolved to a real `brands.id` — the
  original per-chunk brand-resolve LLM call in `build_silver_products.py`
  failed for that chunk and left these unresolved (see that script's own
  per-batch `try/except` around the brand-resolve step). This is the
  CHEAP cohort: `known_brand_id()` is a pure cache lookup first, no LLM
  call at all, and by now a lot of this raw text has already been seen
  and cached from other chunks/chains — only genuinely new brand strings
  need an actual LLM brand-resolve call. This script's default scope.
- **28,997 rows have NEITHER `brandRaw` NOR `brandId`** — the original
  extraction call never even produced a brand for them (a dropped/failed
  extraction chunk, not a failed resolve). Fixing these needs a fresh
  EXTRACT call per row first (same cost class as the original import),
  not just a resolve — real, much bigger scope, deliberately NOT this
  script's default (`--include-unextracted` opts in explicitly).

Reuses `build_silver_products.py`'s own `known_brand_id()`/
`resolve_brand_id()`/`write_brand_alias()`/`existing_brands()`/
`build_brand_prompt()`/`parse_brand_response()` and, for the
`--include-unextracted` path, `build_catalog.py`'s
`_EXTRACT_SYSTEM_PROMPT`/`build_extract_prompt`/`parse_extract_response` —
no new prompt written, same discipline every other script in this
directory follows for extraction/brand-resolve.

Idempotent/resumable, same target_rows()-requeries-fresh pattern as
backfill_silver_categories.py: a killed run just re-queries `brand_id IS
NULL` (further filtered by whether `brand_raw` is set) next time.

Run:
    uv run backfill_silver_brands.py --provider groq --dry-run
    uv run backfill_silver_brands.py --provider groq                       # cheap cohort only (brand_raw already set)
    uv run backfill_silver_brands.py --provider groq --include-unextracted # + the expensive re-extraction cohort
"""

import argparse
from pathlib import Path

import db
from brand_rules import apply_brand_rules, is_blocked_brand_name, rule_drops_brand
from build_catalog import _EXTRACT_SYSTEM_PROMPT, build_extract_prompt, parse_extract_response
from build_silver_products import (
    _BRAND_SYSTEM_PROMPT,
    build_brand_prompt,
    existing_brands,
    known_brand_id,
    parse_brand_response,
    resolve_brand_id,
    write_brand_alias,
)
from categorize import out_of_scope_main_ids, trim_existing
from llm_match import _PROVIDERS, _chunks

# Lowered from 150 (build_silver_products.py's own BRAND_CHUNK) to 60,
# found live 2026-09-23: unlike that script, which only ever resolves the
# handful of unique brand strings surfacing from one 15-row extraction
# chunk, this script aggregates ALL unresolved brand strings across the
# WHOLE target pool up front (often 100s of unique strings) before
# batching — a real 413 Payload Too Large on Groq at 150 confirmed this
# aggregated-batch pattern needs a smaller chunk than the per-extraction-
# chunk pattern BRAND_CHUNK was tuned for.
RESOLVE_CHUNK = 20
EXTRACT_CHUNK = 15  # matches build_silver_products.py's own CHUNK_SIZE — see that file's own comment for why
# rows a phase-2 extract call already answered with NO brand (a broom, loose
# produce) — skipped next run so genuinely unbranded rows aren't re-sent
# forever. Gitignored data/logs; delete it to re-extract everything.
NO_BRAND_PROGRESS = Path(__file__).resolve().parents[2] / "data" / "logs" / "brand_extract_no_brand.txt"


def target_rows(conn, include_unextracted: bool, like: str | None, limit: int | None, chains: list[str] | None = None,
                ids: list[str] | None = None, recheck_no_brand: bool = False):
    # comparison scope (2026-09-26, see categorize.OUT_OF_SCOPE_MAIN_CATEGORIES):
    # non-food rows stop at silver — no brand work. They carry their
    # department (a main category) as category_id; NULL-category rows are
    # kept since they're awaiting classification and are mostly food.
    sql = """
        select sp.id::text, sp.raw_string, sp.brand_raw
        from silver_products sp
        join chains ch on ch.id = sp.chain_id
        left join categories c on c.id = sp.category_id
        where sp.brand_id is null
          and sp.brand_status = 'undetermined'  -- 'unbranded' = confirmed no brand, never re-asked
          and not (coalesce(c.parent_id, c.id)::text = any(%s))
    """
    params: list = [list(out_of_scope_main_ids(conn))]
    if not include_unextracted:
        sql += " and sp.brand_raw is not null"
    if chains:
        sql += " and ch.slug = any(%s)"
        params.append(chains)
    if ids:
        # e.g. the products a brand clean-up just un-branded (brand_cleanup/)
        sql += " and sp.id::text = any(%s)"
        params.append(ids)
    if like:
        sql += " and sp.raw_string ilike %s"
        params.append(f"%{like}%")
    sql += " order by sp.created_at"
    if limit:
        sql += " limit %s"
        params.append(limit)
    with conn.cursor() as cur:
        cur.execute(sql, params)
        rows = cur.fetchall()
    if recheck_no_brand:
        # the log predates brand_status: rows in it were answered "no brand"
        # by an older extraction but never marked 'unbranded', so they sat
        # 'undetermined' and were skipped forever (2,353 rows on 2026-09-29)
        return rows
    no_brand = set(NO_BRAND_PROGRESS.read_text().split()) if NO_BRAND_PROGRESS.exists() else set()
    return [r for r in rows if r[0] not in no_brand]


def run(provider: str, include_unextracted: bool, like: str | None, limit: int | None, dry_run: bool,
        chains: list[str] | None = None, ids: list[str] | None = None, recheck_no_brand: bool = False) -> None:
    caller = _PROVIDERS[provider]
    with db.connect(provider) as conn:
        targets = target_rows(conn, include_unextracted, like, limit, chains, ids, recheck_no_brand)
        print(f"{len(targets)} silver_products row(s) with no brand_id"
              f"{' (incl. unextracted)' if include_unextracted else ' (brand_raw already set only)'}")
        if not targets:
            return

        existing_brands_cache = existing_brands(conn)
        total_resolved = total_still_unresolved = total_extracted = 0

        # --- phase 1: rows with brand_raw already set — resolve only, no extraction call ---
        needs_extract = [(rid, raw) for rid, raw, brand_raw in targets if brand_raw is None]
        has_raw = [(rid, raw, brand_raw) for rid, raw, brand_raw in targets if brand_raw is not None]

        if has_raw:
            print(f"\nphase 1: resolving {len(has_raw)} row(s) with brand_raw already extracted...")
            raw_brands = {brand_raw for _, _, brand_raw in has_raw}
            unresolved_brands = [b for b in raw_brands if known_brand_id(conn, b) is None]
            print(f"  {len(raw_brands) - len(unresolved_brands)} already resolvable from cache, "
                  f"{len(unresolved_brands)} genuinely new brand string(s)")

            if not dry_run and unresolved_brands:
                examples: dict[str, list[str]] = {}
                for _, raw, brand_raw in has_raw:
                    examples.setdefault(brand_raw, []).append(raw)
                for batch in _chunks(unresolved_brands, RESOLVE_CHUNK):
                    trimmed_brands = trim_existing(batch, existing_brands_cache)
                    try:
                        results = parse_brand_response(
                            caller(build_brand_prompt(batch, trimmed_brands, examples), _BRAND_SYSTEM_PROMPT)
                        )
                        for raw_text, existing_brand_id, canonical_name, canonical_name_en in results:
                            if not existing_brand_id and (not canonical_name or is_blocked_brand_name(canonical_name)):
                                # not a brand: clear it off these rows and never re-ask
                                ids = [rid for rid, _, br in has_raw if br == raw_text]
                                with conn.cursor() as cur:
                                    cur.execute(
                                        "update silver_products set brand_raw = null, brand_status = 'unbranded' "
                                        "where id = any(%s) and brand_id is null",
                                        (ids,),
                                    )
                                with NO_BRAND_PROGRESS.open("a") as f:
                                    f.writelines(f"{rid}\n" for rid in ids)
                                continue
                            if existing_brand_id:
                                with conn.cursor() as cur:
                                    cur.execute("select id from brands where id = %s", (existing_brand_id,))
                                    if not cur.fetchone():
                                        existing_brand_id = None
                            brand_id = existing_brand_id or resolve_brand_id(conn, canonical_name, canonical_name_en)
                            write_brand_alias(conn, brand_id, raw_text)
                        conn.commit()
                    except Exception as e:  # noqa: BLE001
                        conn.rollback()
                        print(f"  brand-resolve FAILED for a batch, leaving unresolved: {e}")
                existing_brands_cache = existing_brands(conn)

            if dry_run:
                print(f"  (dry-run — would update {len(has_raw)} row(s))")
            else:
                for rid, raw, brand_raw in has_raw:
                    known = known_brand_id(conn, brand_raw)
                    brand_id = apply_brand_rules(conn, raw, known)
                    if rule_drops_brand(known, brand_id):
                        conn.execute("update silver_products set brand_status = 'unbranded' where id = %s", (rid,))
                    elif brand_id:
                        with conn.cursor() as cur:
                            cur.execute(
                                "update silver_products set brand_id = %s, brand_status = 'matched' where id = %s",
                                (brand_id, rid),
                            )
                        total_resolved += 1
                    else:
                        total_still_unresolved += 1
                conn.commit()
                print(f"  phase 1 done — {total_resolved} resolved, {total_still_unresolved} still unresolved")

        # --- phase 2 (opt-in): rows with no brand_raw at all — fresh extract + resolve ---
        if include_unextracted and needs_extract:
            print(f"\nphase 2: extracting brand for {len(needs_extract)} row(s) with no brand_raw at all...")
            chunks = list(_chunks(needs_extract, EXTRACT_CHUNK))
            print(f"{len(chunks)} chunk(s) of up to {EXTRACT_CHUNK} row(s) each")
            consecutive_failures = 0
            for i, chunk in enumerate(chunks):
                extract_prompt = build_extract_prompt(chunk)
                if dry_run:
                    print(f"\n--- chunk {i + 1}/{len(chunks)} extract request ({len(chunk)} items) ---")
                    print(extract_prompt)
                    continue
                print(f"chunk {i + 1}/{len(chunks)}: extract ({len(chunk)} items) -> {provider}...")
                try:
                    results = parse_extract_response(caller(extract_prompt, _EXTRACT_SYSTEM_PROMPT))
                    consecutive_failures = 0
                except Exception as e:  # noqa: BLE001
                    print(f"  extract FAILED, skipping this chunk entirely: {e}")
                    consecutive_failures += 1
                    if consecutive_failures >= 5:
                        print("  5 consecutive failures — provider throttled, stopping this pass (safe to resume)")
                        break
                    continue

                ids_in_batch = {rid for rid, _ in chunk}
                by_id = {rid: raw for rid, raw in chunk}
                raw_brands = {b for aid, b, _, _ in results if aid in ids_in_batch and b}
                unresolved_brands = [b for b in raw_brands if known_brand_id(conn, b) is None]
                not_brands: set[str] = set()
                if unresolved_brands:
                    examples: dict[str, list[str]] = {}
                    for aid, b, _, _ in results:
                        if aid in by_id and b:
                            examples.setdefault(b, []).append(by_id[aid])
                    for batch in _chunks(unresolved_brands, RESOLVE_CHUNK):
                        trimmed_brands = trim_existing(batch, existing_brands_cache)
                        try:
                            resolve_results = parse_brand_response(
                                caller(build_brand_prompt(batch, trimmed_brands, examples), _BRAND_SYSTEM_PROMPT)
                            )
                            for raw_text, existing_brand_id, canonical_name, canonical_name_en in resolve_results:
                                if not existing_brand_id and (not canonical_name or is_blocked_brand_name(canonical_name)):
                                    not_brands.add(raw_text)  # SKU code / generic word — leave the row unbranded
                                    continue
                                if existing_brand_id:
                                    with conn.cursor() as cur:
                                        cur.execute("select id from brands where id = %s", (existing_brand_id,))
                                        if not cur.fetchone():
                                            existing_brand_id = None
                                brand_id = existing_brand_id or resolve_brand_id(conn, canonical_name, canonical_name_en)
                                write_brand_alias(conn, brand_id, raw_text)
                            conn.commit()
                        except Exception as e:  # noqa: BLE001
                            conn.rollback()
                            print(f"  brand-resolve FAILED for a batch, leaving unresolved: {e}")
                    existing_brands_cache = existing_brands(conn)

                for aid, brand_raw, _packaging, _variant in results:
                    if aid not in ids_in_batch or not brand_raw or brand_raw in not_brands:
                        continue
                    known = known_brand_id(conn, brand_raw)
                    brand_id = apply_brand_rules(conn, by_id[aid], known)
                    status = "unbranded" if rule_drops_brand(known, brand_id) else None
                    with conn.cursor() as cur:
                        cur.execute(
                            "update silver_products set brand_raw = %s, brand_id = %s, "
                            "brand_status = coalesce(%s, case when %s::uuid is null then brand_status else 'matched' end) where id = %s",
                            (brand_raw, brand_id, status, brand_id, aid),
                        )
                    total_extracted += 1
                conn.commit()
                answered = {aid for aid, *_ in results if aid in ids_in_batch}
                branded = {aid for aid, brand_raw, *_ in results
                           if aid in ids_in_batch and brand_raw and brand_raw not in not_brands}
                # the model answered for these rows and found no brand: record
                # it (BrandMatchStatusEnum.Unbranded) instead of leaving them
                # undetermined for the next pass to ask again
                with conn.cursor() as cur:
                    cur.execute(
                        "update silver_products set brand_status = 'unbranded' "
                        "where id = any(%s) and brand_id is null and brand_status = 'undetermined'",
                        (list(answered - branded),),
                    )
                conn.commit()
                with NO_BRAND_PROGRESS.open("a") as f:
                    f.writelines(f"{aid}\n" for aid in answered - branded)
                print(f"  chunk {i + 1}/{len(chunks)} done — {total_extracted} extracted+resolved so far")

        if not dry_run:
            print(f"\ndone — phase 1: {total_resolved} resolved / {total_still_unresolved} unresolved; "
                  f"phase 2: {total_extracted} extracted+resolved")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="groq")
    parser.add_argument("--include-unextracted", action="store_true",
                         help="also process the much larger cohort with no brand_raw at all "
                         "(needs a fresh extract call per row, not just a resolve)")
    parser.add_argument("--like", help="only process rows whose raw_string contains this substring")
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--recheck-no-brand", action="store_true",
                        help="also re-ask rows in the old no-brand log that are still 'undetermined'")
    parser.add_argument("--chains", help="comma-separated chain slugs to limit to, e.g. ramstore,spar")
    parser.add_argument("--ids-file", help="only these silver_products ids (one per line)")
    args = parser.parse_args()
    ids = [l.strip() for l in open(args.ids_file) if l.strip()] if args.ids_file else None
    run(args.provider, args.include_unextracted, args.like, args.limit, args.dry_run,
        args.chains.split(",") if args.chains else None, ids, args.recheck_no_brand)
