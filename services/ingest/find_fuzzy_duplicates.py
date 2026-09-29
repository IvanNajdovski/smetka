#!/usr/bin/env python3
"""Finds NEAR-duplicate (not exact-text) single-chain gold_products within
the same (category, unitType, size, packageSize) block, and queues each
pair as a `gold_merge_candidates` row (source='fuzzy_suggestion') for a
human admin to review — never merges anything itself.

Gold-layer port, 2026-09-19, of the original products/product_aliases-based
version — see services/ingest/CLAUDE.md's "products/productAliases
retired" note. Same detection logic, just targeting gold_products (via
build_gold_products.py's single_chain_gold_products()/
group_merge_candidates(), the gold-layer equivalents of the old
llm_match.py functions this file used to import) and
gold_merge_candidates/gold_merge_candidate_members instead of the old
tables.

This is the resurrection of a fuzzy-similarity pre-filter built earlier
this session for cross_chain_merge()'s AUTO-merge path, then fully
reverted after live testing found real false positives (same-brand,
different-variant products sharing most tokens on a short name scoring
>=92 — e.g. two Labello lip balm colors). That risk is specific to
AUTO-merging without a human in the loop — since a human now reviews every
suggestion here (see services/api's merge-review module), the same scoring
approach is safe to reuse, just as a suggestion, not a decision.

Threshold is deliberately set ABOVE the STRAGGLER_FUZZY_MERGE_THRESHOLD
(92) a narrower, differently-blocked safety net elsewhere in this pipeline
uses, even though this reuses the exact same rapidfuzz.fuzz.token_sort_ratio
scorer: that narrower threshold is proven safe under a much tighter block
(also blocked by the chain's own raw description text) — this scan uses
the same broad (category, size) blocking group_merge_candidates() does,
the exact scope 92 was already proven UNSAFE at, live, this session.
FUZZY_SUGGEST_THRESHOLD=95 is a deliberately higher bar to compensate for
that looser blocking.

Pairwise, not transitive: each qualifying PAIR (score in
[FUZZY_SUGGEST_THRESHOLD, 100)) becomes its own 2-member candidate, rather
than clustering 3+ items via score transitivity (A~B~C doesn't imply A~C
for fuzzy text scores — the exact kind of mistake a naive union-find over
fuzzy scores would make). A real near-duplicate cluster of 3+ items just
surfaces as multiple overlapping pairs; the review UI already supports
picking a subset per candidate (see MergeReviewService.approve()), and an
admin can approve/reject each pair independently. Pairs scoring exactly
100 (true text-identical) are skipped — that's find_exact_duplicates.py's
job, no need to duplicate it here.

Idempotent the same way find_exact_duplicates.py is (reuses its
already_queued() directly): skips a pair if a pending/rejected candidate
already exists covering that exact 2-member set.

Run:
    uv run find_fuzzy_duplicates.py                # writes + prints a summary
    uv run find_fuzzy_duplicates.py --dry-run
    uv run find_fuzzy_duplicates.py --like Лабело
"""

import argparse
import itertools
import re

from rapidfuzz import fuzz

import db
from build_gold_products import group_merge_candidates, single_chain_gold_products
from find_exact_duplicates import already_queued, member_chain_slugs

FUZZY_SUGGEST_THRESHOLD = 95

_NUMBER_RE = re.compile(r"\d+")


def _numbers(text: str) -> frozenset[str]:
    return frozenset(_NUMBER_RE.findall(text))


def _has_negation_mismatch(name_a: str, name_b: str) -> bool:
    """True if the two names differ specifically by a "не-" (not-/un-)
    prefix on an otherwise-shared word — a real semantic flip in
    Macedonian (still/sparkling water "газирана"/"негазирана",
    roasted/unroasted "печен"/"непечен", salted/unsalted, etc.), not noise
    a text-similarity scorer should treat as the same product — true
    regardless of brand (same-brand still vs sparkling, e.g. Maja/
    Kozuvchanka water, are still genuinely different products). Confirmed
    live 2026-09-02: "Пелистерка вода негазирана" vs "...газирана" (SAME
    BRAND, still vs sparkling) scored 97 and was queued as a duplicate
    before this guard existed — found via user review, not caught by the
    numeric-mismatch guard (neither name has a digit difference here)."""
    tokens_a = set(name_a.lower().split())
    tokens_b = set(name_b.lower().split())
    only_a = tokens_a - tokens_b
    only_b = tokens_b - tokens_a
    for ta in only_a:
        for tb in only_b:
            if ta == "не" + tb or tb == "не" + ta:
                return True
    return False


# a size-less block (NULL unitType/sizeValue — clothing, electronics, other
# non-weighed goods) can collapse an entire category into one giant bucket;
# pairwise comparison inside a block this large is wasted work chasing
# almost-certainly-unrelated items, not a real duplicate signal — skip and
# report rather than silently taking a very long time.
MAX_BLOCK_SIZE = 300


def find_fuzzy_pairs(rows: list[tuple]) -> tuple[list[tuple], int]:
    """Within each (category, unitType, size, packageSize) block, returns
    [(row_a, row_b, score), ...] for every pair scoring in
    [FUZZY_SUGGEST_THRESHOLD, 100) — excludes exact-text matches (100),
    already find_exact_duplicates.py's job. Also returns how many
    oversized blocks were skipped."""
    blocks = group_merge_candidates(rows)
    pairs = []
    oversized_skipped = 0
    for block in blocks:
        if len(block) > MAX_BLOCK_SIZE:
            oversized_skipped += 1
            continue
        for a, b in itertools.combinations(block, 2):
            name_a, name_b = a[1], b[1]
            if name_a == name_b:
                continue
            # a real spec difference (size/count/model number embedded in
            # the name text itself, e.g. a dimensional item with no parsed
            # structured size) almost always shows up as a differing digit
            # sequence — token_sort_ratio doesn't weight numbers specially,
            # so "Вазна ... 30см" vs "Вазна ... 37см" scores 96 despite
            # being two different real products. Found live in this
            # detector's own first dry run, before writing anything.
            if _numbers(name_a) != _numbers(name_b):
                continue
            if _has_negation_mismatch(name_a, name_b):
                continue
            score = fuzz.token_sort_ratio(name_a, name_b)
            if score >= FUZZY_SUGGEST_THRESHOLD:
                pairs.append((a, b, score))
    return pairs, oversized_skipped


def enqueue_candidate(conn, gold_product_ids: list[str], score: float) -> None:
    row = conn.execute(
        "insert into gold_merge_candidates (source, status, score) values ('fuzzy_suggestion', 'pending', %s) returning id",
        (score,),
    ).fetchone()
    candidate_id = row[0]
    for gid in gold_product_ids:
        conn.execute(
            "insert into gold_merge_candidate_members (merge_candidate_id, gold_product_id) values (%s, %s)",
            (candidate_id, gid),
        )
    conn.commit()


def run(like: str | None = None, dry_run: bool = False) -> None:
    with db.connect() as conn:
        rows = single_chain_gold_products(conn, like)
        print(f"{len(rows)} single-chain gold product(s) to check")
        pairs, oversized_skipped = find_fuzzy_pairs(rows)
        print(
            f"{len(pairs)} fuzzy-duplicate pair(s) found (score >= {FUZZY_SUGGEST_THRESHOLD}), "
            f"{oversized_skipped} oversized block(s) skipped (> {MAX_BLOCK_SIZE} members)\n"
        )

        queued = skipped = 0
        for a, b, score in pairs:
            gold_product_ids = [str(a[0]), str(b[0])]

            if dry_run:
                chains_by_id = member_chain_slugs(conn, gold_product_ids)
                chains_ab = sorted({slug for slugs in chains_by_id.values() for slug in slugs})
                print(f'{score:.0f}  "{a[1]}"  <->  "{b[1]}"  chains: {chains_ab}')
                for gid in gold_product_ids:
                    print(f"    id={gid}")
                continue

            if already_queued(conn, gold_product_ids):
                skipped += 1
                continue

            enqueue_candidate(conn, gold_product_ids, score)
            queued += 1
            print(f'queued ({score:.0f}) "{a[1]}"  <->  "{b[1]}"')

        if dry_run:
            print(f"\n{len(pairs)} pair(s) total (dry run — nothing written)")
        else:
            print(f"\n{queued} candidate(s) queued, {skipped} already queued/reviewed, skipped")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--like", help="only check canonical_names containing this substring")
    parser.add_argument("--dry-run", action="store_true", help="print candidates only, no writes")
    args = parser.parse_args()
    run(args.like, args.dry_run)
