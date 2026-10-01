# Task: CI on GitHub Actions plus unit tests for the parsers

Written 2026-10-01 for a Claude Code cloud session. Read the root `CLAUDE.md`,
`services/api/CLAUDE.md` and `services/ingest/CLAUDE.md` first.

## Goal

There's no CI, and `services/ingest` has no tests at all. Many bugs recorded
in `services/ingest/CLAUDE.md` were in small pure functions: number formats,
size parsing, name building and listing comparison. Tests pin that
behavior so it can't silently regress.

## Scope

### GitHub Actions (`.github/workflows/ci.yml`)
- On every push and pull request.
- The Node job runs `pnpm install --frozen-lockfile`, `pnpm build`,
  `pnpm run lint`, `pnpm run typecheck` and `pnpm run test`. Use the
  Node/pnpm versions the repo pins (check `package.json` `packageManager`
  and `engines`).
- `services/api` tests that need Postgres get a `postgres` service
  container, with migrations from `services/api/drizzle/` applied.
- The Python job uses `uv sync` and `uv run pytest` in `services/ingest`.
- No secrets and no LLM or provider calls. Every test must pass offline.

### services/ingest unit tests (pytest, a uv dev dependency)
Write table-driven tests from the real examples in `services/ingest/CLAUDE.md`:
- Number parsing per chain:
  - `parsers/ceni_zur.py` `_num`: "2,900.00" → 2900.
  - `parsers/kam.py`: "1.199ден." → 1199.
  - `parsers/dm_mk.py` `_num`: "2.999" → 2999.
  - Lidl HR's comma-decimal column.
- `normalize.parse_size`: Cyrillic and Latin units (250GR, 1.5L, 500ML),
  "6h0.33l", "5+1 ГРАТИС", "4+2", "18Г 8/1". Count sizes such as
  "ВЛАЖНИ 72/1" must not become a multipack.
- `build_catalog.name_from_raw` / `build_canonical_name`: no
  "(unbranded)"; size, codes and brand words dropped; Spar Latin
  keyboard decoded ("SIREWE" → сирење).
- `build_gold_products._same_listing`: the same words in a different
  order, promo words and abbreviations are the same listing.
  "газирана"/"негазирана" are not.
- `build_gold_products.parse_response`: backslash-safe parsing ("VE\I").
- `llm_match`'s "Extra data" JSON recovery, and `_embedded_error_code`.
- `audit_silver_products.is_grounded` on the documented good and bad
  examples.

If a function is hard to import because of module-level side effects
(env keys, DB connections), make the smallest refactor that fixes that,
and say so in the PR.

Some existing behavior may disagree with what CLAUDE.md describes. Don't
change the behavior. Mark that test `xfail` with a reason and list it in
the PR.

## Deliverable

- Branch `ci-and-tests` from `catalog-quality-2026-09-30`.
- A PR into that branch. Don't merge it.
- CI must be green on the PR. If something can't pass, explain why.
- Add a short "Tests and CI" section to the root `CLAUDE.md`.
