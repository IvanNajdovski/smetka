# CLAUDE.md

Guidance for Claude Code in this repository. This file loads in every
session, so keep it short: anything that matters for one module goes in that
module's own `CLAUDE.md` (loaded only when Claude reads files there), a
path-scoped `.claude/rules/` file, or a skill in `.claude/skills/`. Update
the most specific file in the same change that makes it stale. History
belongs in git, not here.

## What this is

Сметка (Smetka): a receipt-based spending tracker for North Macedonia,
starting with groceries. Users photograph fiscal receipts; the app shows
what they spend, their personal inflation rate, and promotions on products
they buy at stores they use. Chains must publish per-store price lists daily
(Consumer Protection Law, from 18 April 2025), and archiving those lists is
the core asset. Pharmacies publish too and are in scope: the framing is
"where could I have found this cheaper", not groceries narrowly
(`docs/SPEC.md`'s grocery framing predates this).

**Comparison scope (2026-09-24): food and the everyday basket.** In scope:
food, drinks, alcohol, coffee/tea, household & cleaning, personal care &
cosmetics, baby, pet, tobacco, electronics & appliances. Out of scope (kept
in `silver_products`, processed no further): clothing & footwear, office &
school, toys, furniture & decor, kitchen & yard, automotive & bicycle,
"Other". Source of truth: `services/ingest/categorize.py`'s
`OUT_OF_SCOPE_MAIN_CATEGORIES`.

**Differentiator:** competitors (pazarluk.mk, najdicena.mk) are anonymous
comparison sites; this product knows what each user actually buys.

## Decisions that differ from docs/SPEC.md and docs/SCAFFOLD.md

- **Drizzle, not Prisma** (`services/api/src/modules/database/schema.ts` is
  the source of truth).
- **Custom email+password auth** in `services/api` (bcryptjs + JWT), not
  Supabase/magic links, with email confirmation, password reset and
  logins ended by a per-account version, and 15-minute access tokens
  renewed by a rotating per-device refresh token (`services/api/CLAUDE.md`,
  Auth).
- **No `packages/config`**: each app keeps its scaffolder's config; only
  `tsconfig.base.json` is shared, by `packages/*`.
- **Three packages instead of `packages/shared`**: `shared-types`,
  `validation` (Zod), `api-client` (typed fetch). A new route that an app
  calls gets its schema, client method and types in the same change; apps
  never call `fetch` directly.
- **No `infra/`**: Postgres is the root `docker-compose.yml`; migrations live
  in `services/api/drizzle/`.

## Layout

pnpm workspaces + Turborepo. `services/ingest` is Python (uv) and not a
workspace member.

```
apps/mobile        Expo (React Native) — the primary app       apps/mobile/CLAUDE.md
apps/web           Next.js — the public site (deployed)          apps/web/CLAUDE.md
apps/admin         Next.js — admin tools, local only (:3002)     apps/admin/CLAUDE.md
services/api       NestJS + Fastify + Drizzle, Postgres         services/api/CLAUDE.md
services/ingest    price-data pipeline (archive, parse, match)  services/ingest/CLAUDE.md
packages/shared-types, packages/validation, packages/api-client,
packages/ui        (shared React atoms + theme CSS, TS source)
deploy/            smetka.mk on the NAS: images, compose, runner, tunnel  deploy/README.md
docs/              SPEC.md, SCAFFOLD.md (original briefs), receipt-format.md,
                   tasks/ (briefs for cloud sessions; delete once merged)
```

## Commands

```
pnpm install / dev / build / run lint / run typecheck / run test   # Turbo, from the root
pnpm --filter <api|web|admin|mobile|@smetka/shared-types|@smetka/validation|@smetka/api-client> <script>
pnpm db:up / db:down                    # local Postgres
pnpm db:snapshot -- "<desc>"            # pg_dump to data/db-snapshots/ (+ .info.txt: description, row counts)
pnpm db:snapshot -- --keep "<desc>"     # milestone: data/db-milestones/, never deleted unless the user says so
pnpm db:restore -- <file>               # destructive: drops and recreates everything
cd services/ingest && uv sync && uv run pytest -q
```

## Rules that apply everywhere

- **Workspace packages are consumed as built CommonJS** (`dist/`). Root Turbo
  tasks rebuild them first; running one app alone doesn't. After changing
  `packages/*`, run `pnpm build` (or that package's `build`) or consumers
  keep the old code without any error. Exception: `@smetka/ui` is TS
  source, compiled by each Next app (`transpilePackages`), no build step.
- `tsconfig.base.json` is extended only by `packages/*`; the apps have their
  own. `services/api` uses relative `.js` imports, no path alias.
- **TypeScript naming**: enums end in `Enum`, interfaces start with `I`, type
  aliases start with `T`.
- **UI**: `.claude/rules/ui-components.md` and `.claude/rules/theming.md`
  (load automatically when you open `apps/web` or `apps/mobile` files).
- **Say each thing once (user, 2026-12-22), web and mobile.** Never put an
  icon or logo and text that say the same thing over or under each other: a
  chain is its logo or its name, not both, and a store's name isn't
  repeated when it equals the chain's. The same goes for a figure, link or
  title already on that card or screen. Icon-only things keep an
  accessibility label. Before adding an element, check what beside it
  already says it, and drop one. Exceptions: the tab bar, and a list whose
  rows are the chains themselves (logo beside the name).
- **Branch names say what the work is (user, 2026-12-26):**
  `<area>/<short-topic>`, like `receipts/ramstore-tax-number` or
  `mobile/notification-icon`. Never a generated name
  (`claude/elegant-einstein-u5p87m`): when a session starts on one, create a
  meaningful branch before the first commit and push that. Don't rename a
  branch that has an open PR (GitHub closes the PR).
- **Costly data runs are write → confirm → snapshot.** After any ingest,
  silver/gold matching pass or other slow or quota-burning run: query the
  row counts you expect (an exit code isn't proof, and neither is "the docs
  say it ran"), then `pnpm db:snapshot` right away, before the next step. A
  past session lost a full ingest because it never confirmed or
  snapshotted. Not needed for migrations or ordinary app work. Snapshots are
  local only; copy `data/db-snapshots/` elsewhere if they must survive the
  machine.

- **Save all research in `data/brand-catalogs/`.** Anything found on
  the web about brands, makers or products goes there as it's found, with a
  section in that folder's README, never only in the scratchpad or chat.
  That covers downloaded catalogs (PDF plus extracted text), product lists
  with sizes and URLs, image URLs, cut-out photos, and ownership evidence
  (source URL and quote). Check the folder before researching a brand
  again. Facts from the descriptions pass also go in
  `data/logs/descriptions_unconfirmed.md`.
- **An image search also collects label data.** Whatever page a product
  photo comes from, take the barcode, nutrition and ingredients it shows
  too (empty fields when absent), save them with the source URL and load
  them (`gold_product_barcodes`, `product_label_data`).

## Working efficiently (token budget)

- Read the module's own `CLAUDE.md` and the file you're changing; don't
  sweep the repo. Prefer `Grep` for a symbol over reading whole large files
  (`build_gold_products.py`, `categorize.py` and `schema.ts` are 1,200+
  lines each).
- Keep command output small: `pytest -q`, `tail` logs, read
  `data/logs/quality_<date>.md` rather than the `.json`, add
  `| tail -n 40` to builds. Don't print whole archived files or dumps.
- Repeatable workflows are skills in `.claude/skills/` (adding a chain,
  building silver for a chain, a brand fix pass, snapshotting); use them
  instead of rediscovering the steps.
- Before clearing the context, `/handoff` writes a dated note to
  `.claude/handoffs/` (checked against git, not memory) and pushes it;
  `/handoff resume` picks it up in a new session. Delete a note once its
  work has merged.
- Don't spawn subagents for work you can do with a few direct tool calls.
- Write docs as current state plus gotchas. Don't add dated incident logs;
  put the story in the commit message.

## Build order

Per `docs/SCAFFOLD.md` §8.

0. **Price archive, seeding, parsing: done** for 15 MK sources (10 grocery
   chains, 3 pharmacies, dm.mk via OCR, 1 butcher chain) plus Serbia and
   Croatia tables.
   The ingest worker (`services/api`'s `dist/worker`, separate from the API)
   archives and parses each chain as it comes in, refreshes the site's
   prices once every chain is in (17:00 at the latest), and runs silver for
   new listings plus every gold pass at 00:30 for the day before
   (`run_gold_daily.sh`). Still to do: KAM backfill from 2025-04-18,
   Tinex/Kitgo. Auth was pulled forward ahead of step 1.
1. **Receipt capture + spending screens: built 2026-10-01** (`apps/mobile`,
   `services/api` receipts). Not yet tried with a real receipt or device.
2. Personal inflation: same basket now vs. 3/6/12 months ago.
3. Product mapping: staples by hand, then demand-driven from receipts.
4. Cross-chain comparison + push notifications (Expo Push).
5. Public product pages with price history, once months of archive exist.

## Tests and CI

`.github/workflows/ci.yml`, on every PR and every push to master (not for
changes that only touch `review/`, `docs/`, `data/`, `.claude/` or `*.md`;
the repo is private, so Actions minutes are capped monthly):
- **node**: `pnpm install --frozen-lockfile`, `build`, `lint`, `typecheck`,
  `test` (Node 22). API specs mock the database, except the few that
  skip without `SAVINGS_TEST_SOCKET` (temp tables on the job's Postgres;
  locally: `SAVINGS_TEST_SOCKET=localhost PGPORT=5433 PGUSER=smetka
  PGPASSWORD=smetka`).
- **python**: `uv sync --frozen` + `uv run pytest` in `services/ingest`, with
  a Postgres service and `services/api/drizzle/*.sql` applied. DB-backed
  tests skip locally without `DATABASE_URL`; in CI a skip means setup broke.

Everything runs offline (no secrets, no LLM calls). Table-driven tests in
`services/ingest/tests/` hold real past bugs; add yours when fixing one.
`xfail(strict=True)` marks code that disagrees with its docs.

PRs open with `.github/pull_request_template.md`; keep its review checklist
in step with this file, `.claude/rules/` and the module `CLAUDE.md`s.
