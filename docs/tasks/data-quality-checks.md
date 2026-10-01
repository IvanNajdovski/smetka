# Task: daily data-quality checks for categories, brands, silver and gold

Written 2026-10-01 for a Claude Code cloud session. Read the root `CLAUDE.md`,
`services/ingest/CLAUDE.md` and `services/api/src/modules/database/schema.ts`
first. The ingest CLAUDE.md is long. It records almost every bug this
catalog has had, and most checks below come straight from it.

## Goal

A single read-only script, `services/ingest/quality_checks.py`, that runs
every day from `run_gold_daily.sh`. It catches known catalog problems
coming back and writes a short report. It makes **no LLM calls**, **no
writes** to any table, and no network calls. Today these checks are done
by hand in Claude sessions; this replaces that.

## Data: a real partial fixture, plus synthetic tests

The full database lives only on the owner's machine. A real extract sits
on the `db-fixture` branch (`git fetch origin db-fixture`). It holds
silver, gold, their links, and one row per (chain, raw_string) from
`price_observations`, with a median price and no stores or dates. Its
`README.md` explains how to load it.

It has **no** brands, categories, aliases or manufacturers. So:

- Build the schema in a throwaway Postgres (`apt` or Docker, whichever
  works). Apply `services/api/drizzle/*.sql` in order and load the
  fixture.
- Run every check that only needs silver, gold, links and prices on the
  fixture. Put the real counts and a few real examples per check in the
  PR. Tune thresholds against them, and keep them as named constants at
  the top.
- Checks that need brand or category tables (names, the category tree,
  manufacturers, aliases) are tested on **synthetic** rows only, with
  rows that trigger the check and clean rows that must not. The owner
  runs those on real data locally afterwards.
- Every check also gets a synthetic test, so CI doesn't depend on the
  fixture.
- If the `db-fixture` branch doesn't exist, say so in the PR and fall back
  to synthetic data only.

## Output

- `data/logs/quality_<YYYYMMDD>.json`: per check, the count and up to 20
  example rows (ids plus the readable fields: raw_string, names, chain
  slug).
- `data/logs/quality_<YYYYMMDD>.md`: a short human summary, one line per
  check with its count and the change against the previous day's JSON if
  one exists ("+12"). Put checks that grew at the top.
- Always exit 0. It's a report, not a gate. Connect through `db.py`.
- Add one line to `run_gold_daily.sh`, before the snapshot step.

## Checks

Verify every table and column name against `schema.ts` before writing SQL.
The names here come from documentation and may be slightly off.

### Categories (`categories`)
1. A category is its own parent, or the tree is deeper than 2 levels.
2. `name` isn't Cyrillic, or `name_en` is missing.
3. Subcategories with no silver or gold products (report only).
4. Two subcategories under one department whose names normalize to the
   same thing: lowercase, trim, singular/plural ("Чоколада"/"Чоколади").
   Keep it simple.
5. In-scope silver rows whose `category_id` is a **main** category. Only
   out-of-scope rows may point at a department. The out-of-scope list is
   `categorize.OUT_OF_SCOPE_MAIN_CATEGORIES`, so import it rather than
   copying it.
6. Out-of-scope silver rows that still point at a subcategory.
7. Count of silver rows with NULL `category_id`, per chain.
8. Gold products whose `category_id` differs from the category shared by
   all of their silver members.

### Brands (`brands`, `brand_aliases`)
9. Brands with no silver and no gold products.
10. `canonical_name` not Cyrillic, or `canonical_name_en` missing.
11. Two brands whose names become equal after transliteration and
    normalization. Reuse `categorize._script_normalize` /
    `brand_logos.cyrillic_to_latin`, and add c→k, w→v, x→ks as the
    CLAUDE.md "brand_cleanup/" section describes.
12. Brand names on `data/blocked_brand_names.txt` (via
    `brand_rules.is_blocked_brand_name`), or names that are 1 character.
13. Generic aliases: an alias that isn't a spelling of its own brand but
    appears as a word in the raw strings of 3+ other brands' rows (the
    "Флипс" case).
14. A brand with both `private_label_chain_id` and `manufacturer_id` set.
15. The same `website_url` on brands from different manufacturers.

### Silver (`silver_products`)
16. `brand_status` disagrees with `brand_id`: `matched` must have a brand,
    and a row with a brand must be `matched`.
17. `canonical_name` contains "(unbranded)".
18. Branded rows whose `canonical_name` doesn't start with the brand's
    name (stale names; `rebuild_silver_names.py --stale` fixes these).
19. `size_value` NULL while the raw string has a size (use
    `normalize.parse_size`).
20. Ungrounded rows: `audit_silver_products.is_grounded` is false. Import
    it, don't copy it.
21. Words mixing Latin and Cyrillic letters inside one word.

### Gold (`gold_products`, `silver_products_gold_product`)
22. Gold products with zero members.
23. Members from more than one brand family, using
    `coalesce(manufacturer_id, brand_id)`.
24. Members with different size, unit type or pack count.
25. Two members from the same chain that aren't the same listing (reuse
    `build_gold_products._same_listing`).
26. Price spread above 2× between member chains. Locally, use the latest
    `price_observations` per chain. On the fixture, use `raw_entries`.
    Write the query so it works against either source.
27. `gold_products.brand_id` differs from the brand shared by all members.

If a check needs a helper that drags in heavy imports or a provider key at
import time, factor out the pure function rather than duplicating it.

## Tests

- Add pytest to `services/ingest` as a dev dependency (uv).
- Add one test per check: the seed triggers it, and the clean rows don't.
- Tests run against the throwaway Postgres from `DATABASE_URL`. If it isn't
  set, skip them with a clear message instead of failing.

## Deliverable

- Branch `data-quality-checks` from `master`.
- A PR into that branch. Don't merge it.
- Add a "quality_checks.py" section to `services/ingest/CLAUDE.md`.
- The PR description lists every check, which ones are tested, and anything
  you couldn't verify.
