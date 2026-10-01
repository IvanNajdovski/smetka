# Task: merge gold products that already span chains

Written 2026-10-01 for a Claude Code cloud session. Read the root `CLAUDE.md`
and `services/ingest/CLAUDE.md` first, especially these sections: "Gold
size/brand guard hardening", "Variants are separate gold products", "Price
outliers and rejected pairs" and "Product line is the brand".

## The problem

`build_gold_products.py cross-chain-merge` only considers **single-chain**
gold products (`single_chain_gold_products()`). Once a product forms a
2-chain group, say Vero + Ramstore, it can never join KAM's or Spar's gold
product for the same thing. Two partial groups for one product never merge
either.

A check on 2026-10-01 found that only 12 products are matched at all four
chains (KAM, Vero, Ramstore, Spar). KAM has 442 branded products with a
same-brand, same-size twin at all three other chains. For **151** of them,
the twins were already matched, just into different gold products than
KAM's. Real examples that are split right now:

- Brilijant sunflower oil 1 L: the same product at all four chains, in
  separate gold products.
- Gliss Oil Nutritive shampoo 400 ml: KAM+Vero in one gold product,
  Ramstore and Spar in others.
- Chio paprika chips 130 g; Elit rye rusks 180 g: the same pattern.

Some of the 151 are real variants and must **stay apart**: Nivea shower gel
plain vs Deep Men vs Kokos, Coca-Cola vs Coca-Cola Cherry, Podravka beef
soup vs mushroom soup. A gold product is one exact variant (scent, flavor,
color and fat % are all different products).

## Goal

Add a `multi-chain-merge` subcommand to `services/ingest/build_gold_products.py`.
It merges gold products whose **chain sets don't overlap** (for example
{kam, spar} + {vero, ramstore}, or single-chain {kam} + {vero, ramstore}),
and leaves everything else alone.

## Requirements

1. **Candidates.** Use every in-scope gold product, whatever its chain count
   (same out-of-scope filter as `single_chain_gold_products()`). Block the
   same way `group_merge_candidates()` does: category + unit type + size +
   package size. Require a resolved brand on every product in a block, and
   compare brands by family, `coalesce(manufacturer_id, brand_id)`, as the
   guard does. Never group two products whose member chain sets
   intersect. A chain lists a product once, so a shared chain means they
   aren't the same listing.
2. **Judgment.** Reuse the existing merge prompt, request packing,
   provider call and response parsing (`_MERGE_SYSTEM_PROMPT`,
   `pack_merge_groups`, `parse_merge_response`). Show each product with
   **all its member listings and their chains**, so the model sees every
   raw string, not one canonical name. Extend the prompt only as much as
   needed.
3. **Applying.** Go only through `apply_gold_merge()`. It already refuses
   pairs a person rejected (`rejected_pair`) and rows that don't fit
   (`_fits_existing`: size, brand family, one listing per chain). Keep the
   product with the most chains. Don't write a second merge path.
4. **Safety.**
   - Copy cross-chain-merge's 429 handling: stop after 2 consecutive quota
     errors and commit per request.
   - Add `--dry-run` (build prompts, print a sample, no calls), `--like`
     and `--limit`.
   - Log every merge to `data/logs/multi_chain_merge_<timestamp>.json` with
     the before and after member lists.
5. **Daily run.** Add a step to `services/ingest/run_gold_daily.sh` after
   cross-chain-merge, under the same "only when sync finished" condition.
6. **Tests** (pytest, `services/ingest/tests`, with the existing conftest and
   a fake LLM caller; no network):
   - Two partial groups of the same product with disjoint chains merge into
     one 4-chain product.
   - Overlapping chain sets are never grouped or sent to the model.
   - Variants with the same brand and size stay apart when the fake model
     merges them anyway: `_fits_existing` / `_same_listing` must refuse.
   - A rejected pair is refused.
   - Out-of-scope gold and brandless products are never candidates.
   - The drizzle migrations don't create `gold_merge_candidates` /
     `gold_merge_candidate_members` (a known drift between the migrations
     and the real database, documented in `services/ingest/CLAUDE.md`).
     Create them inside the test, as `tests/test_gold_merge_rejected.py`
     does.
7. **Docs.** Add a section to `services/ingest/CLAUDE.md` describing the pass
   and the gap it closes.

## Data you can use

There's no real database in the cloud. The `db-fixture` branch
(`git fetch origin db-fixture`; its `README.md` explains loading) has real
silver, gold and link rows, but no brands or categories. Use it to sanity-
check candidate grouping logic if useful. Note in the PR what you couldn't
run: there's no LLM key in the cloud, so no real merges. The owner runs
`--dry-run` and then the real pass locally.

## Deliverable

- Branch `multi-chain-gold-merge` from `master`.
- A PR into `master`. Don't merge it.
- `uv run pytest` in `services/ingest` passes. CI runs it with Postgres.
- The PR description lists the design, the tests, and what wasn't verified.
