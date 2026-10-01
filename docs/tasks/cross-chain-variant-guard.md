# Task: stop gold merges of different variants across chains

Written 2026-10-01 for a Claude Code cloud session. Read the root `CLAUDE.md`
and `services/ingest/CLAUDE.md` first, especially these sections: "Variants
are separate gold products", "Gold size/brand guard hardening", "Product line
is the brand", "Price outliers and rejected pairs" and "multi-chain-merge".

## The problem

A gold product is one exact variant. `build_gold_products._fits_existing()` /
`_split_same_chain()` / `_same_listing()` refuse two **different listings from
the same chain** in one gold product. Across chains, though, the only
protection against variants is the model's judgment.

The first real `multi-chain-merge` run (2026-10-01, 2,360 merges) was
reviewed by hand on a random sample. About 4% were wrong, and every error
was the same kind: same brand family, same size, different product.

| Listings merged | What's wrong |
|---|---|
| Spar "KAШA LINO 190GR OVOШJE SO ORIZ", Vero "КАШИЧКА ЛИНО ОВОШЈЕ СО ОРИЗ 190Г", **Ramstore "ЛИНО ОВОШЈЕ СО ИНТЕГ. ЖИТАРИЦИ 190ГР"** | rice vs whole grains |
| Spar "SOK NEKTAR LAJF 1L ANANAS 70%", Ramstore "НЕКТАР ЛАЈФ ПРЕМИУМ АНАНАС 1Л", **Vero "ПИЈАЛАК НЕКТАР ФЕМИЛИ АНАНАС 1Л"** | Life vs Family: two product lines of one maker. The guard compares brand *family* (`coalesce(manufacturer_id, brand_id)`), so different lines of the same maker pass. |
| **KAM "ГРАШОК ПОСЕН КАРНЕКС 400ГР"**, Ramstore/Spar/Vero "ГРАВ … ПОСЕН 400" | lean peas vs lean beans |

All three were split by hand and recorded as rejected pairs.

`services/ingest/tests/fixtures/merge_review_20261001.json` holds **75 real,
hand-reviewed merge results**: these 3 wrong ones (`same_product: false`,
with `odd_one_out` naming the wrong chain's listing) and 72 correct ones.
The correct ones include hard cases that must keep merging:

- Spar's Latin-typed Macedonian vs Cyrillic.
- "AOB" = "за цело тело" (all over body).
- "EKSTROADOR" = Elseve Extraordinary Oil.
- "ТРЕВКИ" = "BILKI" (herbs).
- "КАР.КРОМИД" = "КАРАМЕЛ. КРОМИД".
- Word-order changes.
- Extra words one chain adds ("ПЕТ", "СЛАЈС", "МУЛТИПАК", maker names).

## Goal

Add a cross-chain variant check to the merge guard so these mistakes are
refused, without refusing real matches. It must make no model calls; this is
a deterministic code check.

## Requirements

1. **Brand line rule.** When two listings have *different* resolved brands in
   the same family, allow the merge only if one of them is the maker-level
   brand of the other. For example, a row filed under "Бако" (the maker
   brand) can join "Супремо" (Bako's line). Two different lines of one
   maker, like Life vs Family, must be refused. Decide how to recognise a
   maker-level brand from the data: its name matches its manufacturer's,
   or it is the brand the family resolves to. Explain the choice in a
   comment. Read the "Product line is the brand" section before choosing.
2. **Variant-token rule.** Refuse when listings name **conflicting product
   types or variants**: грашок vs грав, ориз vs житарици. Keep it
   conservative. A missing word on one side is fine, since chains drop
   words; two *different* words for the variant slot are not. One approach
   is curated groups of mutually exclusive words (flavors, grains, legumes,
   colors, scents…), compared after script normalization
   (`categorize._script_normalize`) with Spar's Latin spelling handled.
   Words both sides share don't matter; a conflict needs one group with
   different members on each side. Use your judgment, but every choice
   must hold up on the fixture.
3. **Where it lives.** Make it part of the cross-chain path of
   `_fits_existing()` (or a helper it calls), so `sync`, `cross-chain-merge`
   and `multi-chain-merge` all get it through `apply_gold_merge()` and
   `apply_group`. Don't add a second merge path.
4. **Retro-check of existing merges.** Add `build_gold_products.py
   recheck-merges` (`--dry-run` by default, `--apply` to act). It runs the
   new rules over existing multi-chain gold products and splits the listings
   that fail into their own gold products, the same way
   `split_gold_variants.py` does. It records each split as a rejected
   `gold_merge_candidates` pair (see `rejected_pair()`) and logs to
   `data/logs/recheck_merges_<ts>.json`. It skips gold products a person
   approved (`quality_reviews` verdict ok, approved merge candidates), the
   same way `split_bad_gold_groups.py` does.
5. **Tests** (pytest, `services/ingest/tests`):
   - **Fixture test:** all 3 wrong examples are refused and their
     `odd_one_out` listing is the one split off; **none** of the 72 correct
     ones is refused. Report the exact numbers in the PR.
   - Brand-line rule with synthetic DB rows: maker + line allowed, line +
     line in one family refused, different families still refused, one
     unbranded side unchanged from today's behavior.
   - `recheck-merges` splits a seeded bad group and records the rejected
     pair.
   - The drizzle migrations don't create `gold_merge_candidates` /
     `gold_merge_candidate_members` (known drift). Create them in the test,
     as `tests/test_gold_merge_rejected.py` does.
6. **Docs.** Add a section to `services/ingest/CLAUDE.md`.

## Data

There's no real database or LLM key in the cloud. Use the fixture, plus the
`db-fixture` branch (`git fetch origin db-fixture`; real silver/gold/link
rows, no brands; see its README) if you want to measure how many existing
multi-chain gold products the variant-token rule would flag. Report that
number in the PR if you can. The owner runs `recheck-merges --dry-run` on
the real data afterwards.

## Deliverable

- Branch `cross-chain-variant-guard` from `master`.
- A PR into `master`. Don't merge it. CI must be green.
- In the PR: the design, the fixture results (refused/allowed counts), the
  test counts, and what couldn't be verified.
