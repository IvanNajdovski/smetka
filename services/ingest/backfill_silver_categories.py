"""Backfills `silver_products.category_id` for rows that have none — the
real, NOT-silently-dropped gap `services/ingest/CLAUDE.md`'s "products/
productAliases retired" section already flags: the old `products` table's
`classify_products()` (direct-by-name classification for anything still
uncategorized) was retired along with `products` itself, and no
silver/gold equivalent was ever rebuilt. `build_silver_products.py`
already classifies every row it creates fresh (via `categorize.py`'s
machinery, inline in its own extraction loop) — a row only ends up with
`category_id IS NULL` when that inline classify call failed for the whole
chunk (transient error) or the model genuinely found no fitting existing
subcategory. This script is the retry pass for those, same idea as
`generate_category_suggestions.py`'s classify step but targeting a blank
field instead of proposing a change to an already-set one, so it writes
`category_id` directly rather than queuing a `category_review_candidates`
row for human approval — this isn't overriding a prior human/audit
judgment, it's just finishing an incomplete one, the same operation
`build_silver_products.py` already performs unreviewed for brand-new rows.

Reuses `categorize.py`'s `classify_products_two_stage()` — main
department first, then subcategory scoped to that department — rather
than re-deriving a classification prompt of its own. **Not the original
single flat-1614-subcategory pass** — switched 2026-09-24 after a
category-quality spot-check found real, wrong classifications
(T-shirts/caps landing in "Women's Underwear", a pepper spice landing in
"Bottle cooler", an energy drink in "non-food") traced to
`trim_existing()`'s pure fuzzy-text relevance ranking letting incidental
token overlap in a long raw string outrank the genuinely correct
subcategory among 1,614 candidates at once. See
`classify_products_two_stage()`'s own docstring in `categorize.py` for
the full incident and why narrowing to one department's own subcategories
first (often under 60, needing no trimming at all) fixes it. Never
invents a new category, never trusts a hallucinated id — the same
validate-against-the-real-set guard now lives inside
`classify_products_two_stage()` itself.

Idempotent and resumable: re-querying `category_id IS NULL` each run
means a killed/restarted run just picks up whatever's still unclassified;
a chunk that gets a `null` back from the model (genuinely no fit) stays
`NULL` and will be retried again on the next run — no separate "tried and
failed" marker, since the underlying subcategory taxonomy can grow between
runs and a previously-unfittable item might fit something added since.

Run:
    uv run backfill_silver_categories.py --provider openrouter --dry-run
    uv run backfill_silver_categories.py --provider openrouter
    uv run backfill_silver_categories.py --provider openrouter --like "шише"
"""

import argparse
import hashlib

import db
from categorize import (
    build_classify_prompt,
    classify_products_two_stage,
    load_main_categories,
    out_of_scope_main_ids,
)
from llm_match import _PROVIDERS

CLASSIFY_CHUNK = 100


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def _in_shard(row_id: str, shard_index: int, shard_count: int) -> bool:
    """Same stable hash-based partition as build_silver_products.py — lets
    several providers run disjoint slices of the same NULL-category pool
    concurrently with zero overlap, added 2026-09-24 to run several
    providers at once against this backlog rather than one at a time."""
    digest = hashlib.md5(row_id.encode()).hexdigest()
    return int(digest, 16) % shard_count == shard_index


def target_rows(
    conn,
    like: str | None,
    limit: int | None,
    shard_index: int | None = None,
    shard_count: int | None = None,
) -> list[tuple[str, str, str | None]]:
    # Classify on raw_string, NOT canonical_name — real bug found 2026-09-24:
    # 2,710 null-category rows have a canonical_name collapsed to just
    # "(unbranded)" (plus a size), so the model was literally asked to
    # classify the word "(unbranded)" and answered "no fit", even though the
    # raw strings were perfectly classifiable ("ПРЕСА ЗА ЛУК", "КАРИ ЗАЧИН
    # 50ГР", "СИЛИКОНСКА РАКАВИЦА ЗА ТОПЛО"). canonical_name also routinely
    # drops the product type for branded rows ("Nena", "AGROKREM BLOK").
    # build_silver_products.py already classifies on raw_string; this now
    # matches it (name_en deliberately None, same as that script).
    sql = """
        select id::text, raw_string, null::text
        from silver_products
        where category_id is null
    """
    params: list = []
    if like:
        sql += " and raw_string ilike %s"
        params.append(f"%{like}%")
    sql += " order by created_at"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        rows = cur.fetchall()
    if shard_count is not None:
        rows = [r for r in rows if _in_shard(r[0], shard_index, shard_count)]
    if limit:
        rows = rows[:limit]
    return rows


def run(
    provider: str,
    like: str | None,
    limit: int | None,
    dry_run: bool,
    shard_index: int | None = None,
    shard_count: int | None = None,
    chunk_size: int = CLASSIFY_CHUNK,
) -> None:
    caller = _PROVIDERS[provider]
    with db.connect(provider) as conn:
        targets = target_rows(conn, like, limit, shard_index, shard_count)
        print(f"{len(targets)} silver_products row(s) with no category")
        if not targets:
            return

        main_cats = load_main_categories(conn)
        out_of_scope = out_of_scope_main_ids(conn)  # non-food: department only, see categorize.OUT_OF_SCOPE_MAIN_CATEGORIES
        print(f"{len(main_cats)} main categories available (two-stage classify — see "
              f"categorize.py's classify_products_two_stage() docstring for why)")

        chunks = list(_chunks(targets, chunk_size))
        print(f"{len(chunks)} chunk(s) of up to {chunk_size} row(s) each")

        total_classified = total_still_null = consecutive_failures = 0
        for i, chunk in enumerate(chunks):
            if dry_run:
                # stage B's prompt(s) depend on stage A's real output, so a
                # dry-run can only show the stage-A (main-category) request
                # — the one always-issued, non-conditional call.
                prompt = build_classify_prompt(chunk, main_cats)
                print(f"\n--- chunk {i + 1}/{len(chunks)} stage-A (main category) request ({len(chunk)} items) ---")
                print(prompt)
                continue

            print(f"chunk {i + 1}/{len(chunks)}: two-stage classify ({len(chunk)} items) -> {provider}...")
            try:
                results = classify_products_two_stage(conn, caller, chunk, main_cats, out_of_scope)
                consecutive_failures = 0
            except Exception as e:  # noqa: BLE001
                # non-fatal — this chunk just stays NULL and is retried on
                # the next run (target_rows() re-queries category_id IS
                # NULL fresh every time, no separate "tried" marker needed)
                print(f"  classify FAILED, chunk left unclassified: {e}")
                consecutive_failures += 1
                # a throttled provider costs ~30s of retries per chunk —
                # stop the pass instead (resumable; same guard as
                # recheck_out_of_scope_categories.py / build_gold_products.py)
                if consecutive_failures >= 5:
                    print("  5 consecutive failures — provider throttled, stopping this pass (safe to resume)")
                    break
                continue

            with conn.cursor() as cur:
                for row_id, category_id in results.items():
                    if category_id is None:
                        total_still_null += 1
                        continue
                    cur.execute(
                        "update silver_products set category_id = %s where id = %s",
                        (category_id, row_id),
                    )
                    total_classified += 1
            conn.commit()
            print(f"  chunk {i + 1}/{len(chunks)} done — {total_classified} classified, {total_still_null} left null so far")

        if not dry_run:
            print(f"done — {total_classified} row(s) classified, {total_still_null} row(s) still have no fitting category")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    parser.add_argument("--like", help="only classify rows whose raw_string contains this substring")
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--shard-index", type=int, help="0-based shard to process (with --shard-count) — for running "
        "multiple providers concurrently over disjoint slices of the same NULL-category pool"
    )
    parser.add_argument("--shard-count", type=int, help="total number of shards")
    parser.add_argument("--chunk", type=int, default=CLASSIFY_CHUNK,
                        help="rows per stage-A request — use ~40 on groq (8k-token per-request cap)")
    args = parser.parse_args()
    if (args.shard_index is None) != (args.shard_count is None):
        parser.error("--shard-index and --shard-count must be given together")
    run(args.provider, args.like, args.limit, args.dry_run, args.shard_index, args.shard_count, args.chunk)
