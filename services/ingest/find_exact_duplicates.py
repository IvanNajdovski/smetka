#!/usr/bin/env python3
"""Finds gold_products rows that share the EXACT SAME canonical_name text
within the same (unitType, size, packageSize) block — a much safer signal
than fuzzy text similarity (no false-positive risk the way the rejected
fuzzy-pre-filter had, since there's no ambiguity in an identical string) —
and queues each group as a `gold_merge_candidates` row for a human admin to
approve/reject (see services/api's merge-review module). Never merges
anything itself — approval is what actually runs the merge SQL, in
services/api's MergeReviewService.approve().

Gold-layer port, 2026-09-19, of the original products/product_aliases-based
version — see services/ingest/CLAUDE.md's "products/productAliases
retired" note. Same detection logic (exact text within a size/unit/pack
block, deliberately NOT blocked by category_id — see the original
motivating case below, which applies identically at the gold layer: once
text is byte-identical, category adds no distinguishing signal), just
targeting gold_products instead of the old products table, and
gold_merge_candidates/gold_merge_candidate_members instead of the old
merge_candidates/merge_candidate_members.

Real motivating case, found live 2026-09-02 inspecting Schweppes (against
the old products table, same class of bug the gold layer inherits the
same risk of): "Швепс Пинк Грејпфрут 1л" existed as TWO separate products
with the identical canonical_name (one at {kipper,vero}, one at
{ramstore,zito}) — the cross-chain-merge LLM pass hadn't reached that pair
yet. An exact-text match needs no LLM judgment at all to be confident it's
the same real product. Same day, a still/sparkling-water case: two Evian
still-water listings had byte-identical canonical_name and identical
parsed size, but sat in two different SIBLING categories (a categorize.py
misclassification, same parent) and were invisible to every
category-blocked detector — dropping category from the blocking key can
only surface MORE true positives, never introduce a false one.

Idempotent: before queueing a group, skips it if a pending OR rejected
gold_merge_candidates row already exists covering the exact same
member-gold-product-id set — don't re-flag something an admin already
said no to, and don't duplicate a still-pending row on a second run.

Run:
    uv run find_exact_duplicates.py                # writes + prints a summary
    uv run find_exact_duplicates.py --dry-run       # prints only, no writes
    uv run find_exact_duplicates.py --like Швепс
"""

import argparse
from collections import defaultdict

import db


def gold_products_to_check(conn, like: str | None = None) -> list[tuple]:
    """[(id, canonical_name, canonical_name_en, category_id, unit_type,
    size_value, package_size), ...] for every gold product — no
    require_category-style filter (unlike the old single_chain_products()):
    category is deliberately not part of the blocking key here at all, see
    module docstring."""
    sql = """
        select id, canonical_name, canonical_name_en, category_id,
               unit_type, size_value, package_size
        from gold_products
    """
    params: list[str] = []
    if like:
        sql += " where canonical_name ilike %s"
        params.append(f"%{like}%")
    return conn.execute(sql, params).fetchall()


def find_exact_duplicate_groups(rows: list[tuple]) -> list[list[tuple]]:
    """Within each (unitType, size, packageSize) block — NOT category, see
    module docstring — groups by exact canonical_name text; returns only
    groups with 2+ members."""
    blocks: dict[tuple, list[tuple]] = defaultdict(list)
    for row in rows:
        _, _, _, _, unit_type, size_value, package_size = row
        key = (unit_type, float(size_value) if size_value is not None else None, package_size or 1)
        blocks[key].append(row)

    exact_groups = []
    for block in blocks.values():
        by_name: dict[str, list[tuple]] = {}
        for row in block:
            name = row[1]
            by_name.setdefault(name, []).append(row)
        for name, members in by_name.items():
            if len(members) >= 2:
                exact_groups.append(members)
    return exact_groups


def already_queued(conn, gold_product_ids: list[str]) -> bool:
    """True if a pending or rejected gold_merge_candidates row already
    covers exactly this same set of gold product ids — checked via
    array_agg(... order by gold_product_id) equality against the sorted
    input, so it only matches an EXACT set, not a subset/superset."""
    sorted_ids = sorted(gold_product_ids, key=str)
    row = conn.execute(
        """
        select 1
        from gold_merge_candidates mc
        join gold_merge_candidate_members mcm on mcm.merge_candidate_id = mc.id
        where mc.status in ('pending', 'rejected')
        group by mc.id
        having array_agg(mcm.gold_product_id order by mcm.gold_product_id) = %s::uuid[]
        """,
        (sorted_ids,),
    ).fetchone()
    return row is not None


def enqueue_candidate(conn, gold_product_ids: list[str]) -> None:
    row = conn.execute(
        "insert into gold_merge_candidates (source, status) values ('exact_duplicate', 'pending') returning id"
    ).fetchone()
    candidate_id = row[0]
    for gid in gold_product_ids:
        conn.execute(
            "insert into gold_merge_candidate_members (merge_candidate_id, gold_product_id) values (%s, %s)",
            (candidate_id, gid),
        )
    conn.commit()


def member_chain_slugs(conn, gold_product_ids: list[str]) -> dict[str, list[str]]:
    """gold_product_id -> sorted chain slugs it already covers, via its
    silver_products_gold_product members — display-only context for a
    reviewer (e.g. two exact-text-duplicate gold products that ALREADY
    each cover different chains is exactly the "hadn't been cross-chain-
    merged yet" case this script exists to catch)."""
    if not gold_product_ids:
        return {}
    rows = conn.execute(
        """
        select spg.gold_product_id, c.slug
        from silver_products_gold_product spg
        join silver_products sp on sp.id = spg.silver_product_id
        join chains c on c.id = sp.chain_id
        where spg.gold_product_id = any(%s::uuid[])
        """,
        (gold_product_ids,),
    ).fetchall()
    result: dict[str, set[str]] = defaultdict(set)
    for gold_product_id, slug in rows:
        result[str(gold_product_id)].add(slug)
    return {gid: sorted(slugs) for gid, slugs in result.items()}


def run(like: str | None = None, dry_run: bool = False) -> None:
    with db.connect() as conn:
        rows = gold_products_to_check(conn, like)
        print(f"{len(rows)} gold product(s) to check")
        groups = find_exact_duplicate_groups(rows)
        print(f"{len(groups)} exact-duplicate group(s) found\n")

        queued = skipped = 0
        for members in groups:
            name = members[0][1]
            name_en = members[0][2]
            gold_product_ids = [str(row[0]) for row in members]
            chains_by_id = member_chain_slugs(conn, gold_product_ids)
            all_chains = sorted({slug for slugs in chains_by_id.values() for slug in slugs})

            if dry_run:
                print(f'"{name}" ({name_en!r}) — {len(members)} gold product(s), chains: {all_chains}')
                for gid in gold_product_ids:
                    print(f"    id={gid} chains={chains_by_id.get(gid, [])}")
                continue

            if already_queued(conn, gold_product_ids):
                skipped += 1
                continue

            enqueue_candidate(conn, gold_product_ids)
            queued += 1
            print(f'queued "{name}" ({name_en!r}) — {len(members)} gold product(s), chains: {all_chains}')

        if dry_run:
            print(f"\n{len(groups)} group(s) total (dry run — nothing written)")
        else:
            print(f"\n{queued} candidate(s) queued, {skipped} already queued/reviewed, skipped")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--like", help="only check canonical_names containing this substring")
    parser.add_argument("--dry-run", action="store_true", help="print candidates only, no writes")
    args = parser.parse_args()
    run(args.like, args.dry_run)
