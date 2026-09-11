#!/usr/bin/env python3
"""Turns audit_categories.py's flagged outliers into real, actionable
suggestions — the missing half of that audit. audit_categories.py only
answers "this listing looks misclassified"; it has no product row id (only
raw text) and no idea what the CORRECT category should be. This script:

1. Reads data/category_audit_progress.jsonl, keeps flagged rows only.
2. Resolves each outlier's raw text back to a real product row — checked
   against BOTH silver_products (raw_string) and catalog_products
   (canonical_name), the two structured-catalog tables that carry
   category_id (see root CLAUDE.md's medallion-architecture note). A raw
   string can resolve to more than one row (the same text can appear at
   more than one chain) — every matching row is a separate target. A
   product not found (data moved on since the audit ran) is skipped, not
   an error.
3. Classifies each resolved product against the EXISTING subcategory
   taxonomy, reusing categorize.py's classify-products machinery
   (load_subcategories/build_classify_prompt/parse_classify_response/
   _CLASSIFY_SYSTEM_PROMPT) rather than re-deriving a second classification
   prompt — this is the exact same "pick the best-fitting existing
   subcategory, by name alone" problem classify_products() already solves
   for uncategorized products, just applied to already-categorized-but-
   probably-wrong ones instead.
4. Queues one category_review_candidates row per ACCEPTED suggestion — a
   suggestion is accepted only if the classifier both returned a category
   AND that category is a real, valid subcategory id it was actually shown
   AND that category differs from the product's current one (the same
   category back is not a useful suggestion — it just means the
   classifier disagrees with the audit that flagged it).

Same detector-only philosophy as every other audit/candidate-queue script
in this directory: never reassigns a product's categoryId itself. A human
approves via services/api's category-review admin module
(POST /admin/category-candidates/:id/approve), which is what actually
writes categoryId.

Idempotent: skips a product that already has ANY category_review_candidates
row (pending, approved, or rejected) — same "don't re-flag something already
queued/reviewed" discipline find_exact_duplicates.py's already_queued() uses
for merge_candidates.

Run:
    uv run generate_category_suggestions.py --provider gemini
    uv run generate_category_suggestions.py --provider gemini --limit 50
    uv run generate_category_suggestions.py --dry-run
"""

import argparse
import json
from pathlib import Path

import db
from categorize import (
    _CLASSIFY_SYSTEM_PROMPT,
    build_classify_prompt,
    load_subcategories,
    parse_classify_response,
    trim_existing,
)
from llm_match import _PROVIDERS

PROGRESS_PATH = Path(__file__).parent / "data" / "category_audit_progress.jsonl"
CLASSIFY_CHUNK = 100


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def load_flagged_outliers(like: str | None = None) -> list[tuple[str, str, str]]:
    """[(current_category_id, current_category_name, outlier_raw_text), ...]
    from audit_categories.py's progress file, flagged rows only."""
    if not PROGRESS_PATH.exists():
        raise SystemExit(f"{PROGRESS_PATH} not found — run audit_categories.py consistency first")
    out = []
    for line in PROGRESS_PATH.read_text().splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        if not row.get("flagged"):
            continue
        name = row["name"]
        if like and like.lower() not in name.lower():
            continue
        for raw in row.get("outliers", []):
            out.append((row["category_id"], name, raw))
    return out


def resolve_target(conn, category_id: str, raw: str) -> list[tuple[str, str, str, str | None]]:
    """[(product_table, product_id, canonical_name, canonical_name_en), ...]
    — every silver_products/catalog_products row currently in category_id
    whose own text matches raw exactly. Usually 0 or 1 rows; can be more
    than 1 if the same raw text is sold by more than one chain."""
    rows = conn.execute(
        """
        select 'silver_products', id::text, canonical_name, canonical_name_en
        from silver_products where category_id = %s and raw_string = %s
        union all
        select 'catalog_products', id::text, canonical_name, canonical_name_en
        from catalog_products where category_id = %s and canonical_name = %s
        """,
        (category_id, raw, category_id, raw),
    ).fetchall()
    return [(table, pid, name, name_en) for table, pid, name, name_en in rows]


def already_queued(conn, product_table: str, product_id: str) -> bool:
    row = conn.execute(
        "select 1 from category_review_candidates where product_table = %s and product_id = %s",
        (product_table, product_id),
    ).fetchone()
    return row is not None


def enqueue_candidate(
    conn,
    product_table: str,
    product_id: str,
    raw_text: str,
    current_category_id: str,
    suggested_category_id: str,
) -> None:
    conn.execute(
        """
        insert into category_review_candidates
            (product_table, product_id, raw_text, current_category_id, suggested_category_id, status)
        values (%s, %s, %s, %s, %s, 'pending')
        """,
        (product_table, product_id, raw_text, current_category_id, suggested_category_id),
    )


def run(provider: str, like: str | None, limit: int | None, dry_run: bool) -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        outliers = load_flagged_outliers(like)
        print(f"{len(outliers)} flagged outlier row(s) in progress file")

        # resolve every outlier to real (table, product_id) targets up front
        # — a raw string can resolve to 0 (product changed/gone since the
        # audit ran, skipped) or more than 1 row (same text at >1 chain).
        targets: list[tuple[str, str, str, str | None, str, str]] = []  # table, id, name, name_en, current_cat_id, raw
        not_found = 0
        for category_id, category_name, raw in outliers:
            matches = resolve_target(conn, category_id, raw)
            if not matches:
                not_found += 1
                continue
            for table, pid, name, name_en in matches:
                if already_queued(conn, table, pid):
                    continue
                targets.append((table, pid, name, name_en, category_id, raw))

        print(f"{not_found} outlier(s) no longer resolve to a real row (skipped)")
        print(f"{len(targets)} product(s) to classify (already-queued ones excluded)")

        if limit:
            targets = targets[:limit]
            print(f"--limit applied: {len(targets)} product(s) this run")

        if not targets:
            return

        chunks = list(_chunks(targets, CLASSIFY_CHUNK))
        print(f"{len(chunks)} request(s)")

        total_queued = total_same_category = total_no_fit = consecutive_failures = 0
        for i, chunk in enumerate(chunks):
            batch = [(pid, name, name_en) for _, pid, name, name_en, _, _ in chunk]
            names = [name for _, name, _ in batch]
            existing_subs = trim_existing(names, load_subcategories(conn))
            prompt = build_classify_prompt(batch, existing_subs)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(chunks)} ({len(chunk)} products) ---")
                print(prompt[:3000])
                continue

            print(f"request {i + 1}/{len(chunks)} ({len(chunk)} products) -> {provider}...", flush=True)
            by_id = {pid: (table, current_cat_id, raw) for table, pid, _, _, current_cat_id, raw in chunk}
            try:
                results = parse_classify_response(caller(prompt, _CLASSIFY_SYSTEM_PROMPT))
            except Exception as e:  # noqa: BLE001
                print(f"  FAILED, skipping: {e}", flush=True)
                consecutive_failures += 1
                if consecutive_failures >= 5:
                    print(f"5 consecutive failures — aborting ({len(chunks) - i - 1} requests left, safe to resume)")
                    break
                continue
            consecutive_failures = 0

            # psycopg returns uuid columns as real uuid.UUID objects, the
            # LLM's JSON response gives plain strings — str()-coerce before
            # comparing, same lesson categorize.py's own classify_products()
            # and consolidate_main_categories() already document hitting.
            valid_category_ids = {str(cid) for cid, _ in existing_subs}
            queued = same_category = no_fit = 0
            for pid, suggested_category_id in results:
                if pid not in by_id:
                    continue  # hallucinated id not in this batch — skip
                table, current_category_id, raw = by_id[pid]
                if suggested_category_id is None:
                    no_fit += 1
                    continue
                if str(suggested_category_id) not in valid_category_ids:
                    # never trust an LLM-provided id blindly — same
                    # hallucination risk categorize.py's own
                    # get_or_create_main_category()/classify_products()
                    # already guard against.
                    no_fit += 1
                    continue
                if str(suggested_category_id) == str(current_category_id):
                    # the classifier agrees with where it already is — the
                    # audit's flag doesn't hold up, not a useful suggestion.
                    same_category += 1
                    continue
                enqueue_candidate(conn, table, pid, raw, current_category_id, suggested_category_id)
                queued += 1

            conn.commit()  # per chunk, not once at the end — see root CLAUDE.md's snapshot discipline
            total_queued += queued
            total_same_category += same_category
            total_no_fit += no_fit
            print(f"  {queued} queued, {same_category} same-category (skipped), {no_fit} no fit")

        if not dry_run:
            print(
                f"\n{total_queued} candidate(s) queued, "
                f"{total_same_category} classifier agreed with current category (skipped), "
                f"{total_no_fit} had no fitting existing subcategory"
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--like", help="only process outliers from categories whose name contains this substring")
    parser.add_argument("--limit", type=int, help="only process this many outlier products this run")
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="gemini")
    parser.add_argument("--dry-run", action="store_true", help="print prompts, no API calls or writes")
    args = parser.parse_args()
    run(args.provider, args.like, args.limit, args.dry_run)
