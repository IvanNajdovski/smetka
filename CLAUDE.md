# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Keeping this file current

This file (and the other `CLAUDE.md`/`.claude/rules/` files in this repo) is
documentation, not a one-time setup note. Whenever a change introduces a new
module, changes an architectural decision, adds a non-obvious convention or
gotcha, or makes something written here stale — update the relevant file in
the same change, the way you'd update a type or a test. Prefer editing the
most specific file that already covers the area (a module's own `CLAUDE.md`
over the root one) rather than piling everything into this file.

## What this is

Сметка (Smetka) is a receipt-based spending tracker for North Macedonia,
starting with groceries. Users photograph fiscal receipts; the app extracts
line items, shows what they actually spend, computes their personal
inflation rate, and notifies them when products they buy regularly go on
promotion at a store they use. Retail chains are legally required (Consumer
Protection Law amendments, in force 18 April 2025) to publish per-store
price lists daily — regular price, unit price, promo price, discount %,
promotion dates — and this product archives those lists daily as its core
asset. That mandate isn't grocery-specific — pharmacies (verified: Zegin
publishes the same per-branch price-list PDFs) are covered too, and are an
explicit part of the plan (see the pharmacy note under Build order) — "where
could I have found this cheaper" is the actual product framing, not
"groceries" narrowly. `docs/SPEC.md`'s "grocery spending tracker" framing
predates that decision — don't take it as a scope boundary.

**Differentiator:** existing competitors (pazarluk.mk, najdicena.mk) are
anonymous, stateless, web-only comparison sites. They cannot personalise
because they don't know what any specific person buys. This product does,
because it's built around each user's own receipts.

See `docs/SPEC.md` and `docs/SCAFFOLD.md` for the original product/technical
brief this repo was scaffolded from, and the section below for where the
actual implementation deliberately diverges from those documents.

## Decisions that diverge from docs/SPEC.md and docs/SCAFFOLD.md

The brief left several implementation choices open ("fast path if solo") or
specified a default that this repo doesn't follow. Recorded here so a future
read of `docs/SPEC.md`/`docs/SCAFFOLD.md` doesn't contradict the actual code:

- **ORM: Drizzle, not Prisma.** `docs/SCAFFOLD.md` names Prisma; this repo
  uses Drizzle (`services/api/src/modules/database/schema.ts` as the source
  of truth, SQL migrations generated into `services/api/drizzle/`), matching
  how a sibling project on this machine (preprop) does it.
- **Auth: custom email+password, not Supabase or magic-link.** `docs/SPEC.md`
  suggests Supabase or email-magic-link/OTP as the fast path. This repo will
  use a self-hosted NestJS auth module against `app_users` (bcrypt password
  hash, JWT) — not yet built (see Build order below); the `app_users` schema
  already has `passwordHash`/`verificationToken` columns for it. If this
  changes, update `services/api/src/modules/database/schema.ts` and this
  note together.
- **No `packages/config`.** `docs/SCAFFOLD.md` proposes a shared
  eslint/tsconfig/prettier package. Each app instead keeps whatever config
  its own scaffolding tool generated (Nest CLI for `services/api`,
  `create-next-app` for `apps/web`, `create-expo-app` for `apps/mobile`) —
  only `tsconfig.base.json` is actually shared, extended by `packages/*`
  only.
- **`packages/shared` split into `packages/shared-types` (+ future
  `packages/validation`, `packages/api-client`).** `docs/SCAFFOLD.md`
  proposes one `packages/shared`. Only `packages/shared-types` exists so far
  (domain types, see below) — add `packages/validation` (Zod DTOs) and
  `packages/api-client` (typed fetch client) when `services/api` grows real
  routes for `apps/mobile`/`apps/web` to call, following
  `packages/shared-types`'s `package.json`/`tsconfig.json` shape.
- **`infra/` doesn't exist.** Local Postgres is a root-level
  `docker-compose.yml` (not `infra/docker/`); there's no separate
  `infra/migrations/` — migrations live with the schema that generates them,
  `services/api/drizzle/`.

## Monorepo structure

pnpm workspaces + Turborepo (`turbo.json`). `services/ingest` is Python and
is **not** a pnpm workspace member (see `pnpm-workspace.yaml`).

```
apps/
  mobile/           Expo (React Native), TypeScript — the primary app
  web/               Next.js (App Router) — landing page only for v1
services/
  api/               NestJS + Fastify, Drizzle ORM, Postgres
  ingest/            Python (uv) — daily price-list archiver + parser
packages/
  shared-types/      TS domain types shared by api/web/mobile
docs/
  SPEC.md            original product/technical brief
  SCAFFOLD.md         original scaffolding brief (build order, repo layout)
  receipt-format.md  Macedonian fiscal receipt layout (QR + OCR body)
```

## Commands

Root-level (Turbo-orchestrated across `apps/*`, `packages/*`, `services/api`):

```
pnpm install          # install and link the workspace
pnpm dev               # turbo run dev — starts api/web/mobile dev servers
pnpm build             # turbo run build
pnpm run lint          # turbo run lint
pnpm run typecheck     # turbo run typecheck (only packages/* define this script)
pnpm run test          # turbo run test
pnpm db:up              # docker compose up -d — local Postgres for services/api
pnpm db:down            # docker compose down
```

Use `pnpm --filter <package-name> <script>` to target one workspace member
(names: `api`, `web`, `mobile`, `@smetka/shared-types`), e.g.
`pnpm --filter api db:migrate`. See `services/api/CLAUDE.md` for
`services/api`-specific commands (`db:*`, the required `.env`).

`services/ingest` is separate — see `services/ingest/CLAUDE.md` and its
`README.md` (`uv sync`, `uv run archiver.py`).

## Architecture

### Workspace packages are built, not consumed as raw source

`packages/*` compile to CommonJS (`dist/` + `.d.ts`) via `tsc`; apps import
the compiled output, not the TS source directly — same reasoning as the
sibling `preprop` project: `services/api` and `apps/mobile`/`apps/web` each
resolve modules through their own toolchain (Nest's build, Metro, Next's
webpack/Turbopack), and CommonJS is the common denominator all of them can
consume without per-toolchain special-casing. Turbo's tasks all
`dependsOn: ["^build"]`, so running any of them from the root rebuilds
`packages/*` first. Running an app in isolation (e.g.
`pnpm --filter mobile start`) does **not** rebuild its `packages/*`
dependencies — after changing `packages/shared-types`, run
`pnpm --filter @smetka/shared-types build` (or `pnpm build` from the root)
before the change is visible to consumers.

### tsconfig layering

`tsconfig.base.json` (`nodenext`/`nodenext` module/resolution) is extended
only by `packages/*`. `services/api`, `apps/web`, `apps/mobile` each have
self-contained `tsconfig.json` files produced by their own scaffolding tool
and do **not** extend `tsconfig.base.json`. `services/api` deliberately
doesn't use a `modules/*`/`@/*` path alias (unlike preprop's `apps/api`) —
its build pipeline doesn't rewrite them reliably under ESM/`nodenext`, so
imports inside `services/api/src` stay relative.

### packages/shared-types

Domain types mirroring `services/api`'s Drizzle schema
(`services/api/src/modules/database/schema.ts`) 1:1: `IChain`, `IStore`,
`IFiscalDevice` (`chain.ts`); `IProduct`, `IProductAlias`,
`ProductUnitTypeEnum`, `ProductAliasSourceEnum` (`product.ts`);
`IPriceObservation` (`price.ts`) — the irreplaceable asset described in
`docs/SPEC.md` §4/`docs/SCAFFOLD.md` §4; `IAppUser` (`user.ts`, deliberately
excludes `passwordHash`/`verificationToken`, same public/auth-only split as
preprop's `IUser`); `IReceipt`, `IReceiptLine`, `ReceiptParseStatusEnum`,
`VatClassEnum` (`receipt.ts`, see `docs/receipt-format.md`); `IUserProductStat`,
`INotificationLogEntry` (`stat.ts`).

### services/api (NestJS + Fastify + Drizzle)

Scaffolded with only a DB-backed `/health` endpoint — no business logic yet
(see Build order below). See `services/api/CLAUDE.md` for the module
structure, the Drizzle/migration workflow, and the Fastify-vs-Express and
`incremental`/`deleteOutDir` gotchas already headed off in this scaffold.

### services/ingest (Python, uv)

The full daily pipeline (`run_daily.py`: archive -> reseed stores -> parse)
is built and verified against real data, not just scaffolded — one
adapter/parser module pair per chain (`vero`, `kam`, `ramstore`, `kipper`,
`stokomak` so far). See `services/ingest/CLAUDE.md`.

### apps/web (Next.js — landing page only for v1)

Static marketing page (`src/app/page.tsx`). Tailwind v4, CSS-first config in
`src/app/globals.css` — see `.claude/rules/theming.md` for the token
contract before touching any color. No component library or context
infrastructure exists yet (nothing beyond the one page needs it) — see
`.claude/rules/ui-components.md` for the convention to follow once it does.

### apps/mobile (Expo — the primary app)

Expo SDK 57 (managed), TypeScript, styled with NativeWind (Tailwind for React
Native) — see `.claude/rules/theming.md` for the token contract (same
variable names as `apps/web`, different runtime) and
`.claude/rules/ui-components.md` for component organization. Currently just
the scaffold's demo screen (`App.tsx`) proving the theming pipeline works —
no camera/OCR/receipt-capture code yet (see Build order below).
`apps/mobile/CLAUDE.md` points to `apps/mobile/AGENTS.md`, which flags that
Expo has changed significantly since older training data.

## Build order

Per `docs/SCAFFOLD.md` §8 — scaffolding is done (everything above):

0. **Archiver, seeding, and parsing — done and verified end-to-end against
   real data for five chains: Vero, KAM, Ramstore, Kipper, Stokomak.**
   `services/ingest/run_daily.py` runs `archiver.py` -> `seed_stores.py` ->
   `parse.py` daily. 384 real stores seeded (17 Vero, 86 KAM with real
   coordinates, 36 Ramstore, 164 Kipper, 81 Stokomak). 1,213,135
   `price_observations` rows across both archived days (2026-08-28:
   Vero/KAM/Ramstore/Kipper; 2026-08-29: Stokomak, a separate manifest day —
   see `services/ingest/CLAUDE.md`'s "Manifests are per-day" note), 518MB;
   idempotency independently re-verified (a second full run produced
   identical counts, not duplicates). See `services/ingest/CLAUDE.md` for
   each chain's discovery mechanism and real column layout — **all five have
   turned out completely different from each other**, don't assume a sixth
   will match any of them; also documents a real design mistake worth not
   repeating (Stokomak's first `discover()` cut probed page-by-page and ran
   for nearly an hour before being killed — fixed by computing page counts
   instead of probing). Stokomak's price-check tool turned out to be a
   separate third-party platform (`stokomak.proverkanaceni.mk`) iframed into
   its own site, not self-hosted — worth checking whether the same vendor
   covers other still-unbuilt chains before assuming each needs its own
   from-scratch investigation. Still needed: backfilling KAM from
   2025-04-18; Tinex/Zito/Kitgo (grocery, not investigated at all yet);
   **pharmacies are explicitly in scope, not just groceries** (see "What
   this is" above) — Zegin confirmed live (per-branch PDFs at a discoverable
   URL pattern, a Drupal site), Aptekieurofarm and dm.mk not yet
   investigated — deliberately deferred until the grocery chains are further
   along; and actually wiring the cron/DSM Task Scheduler trigger (the
   script is ready, see `services/ingest/README.md`).
1. Receipt capture (QR + on-device OCR) in `apps/mobile` -> `receipts`,
   `receipt_lines`; spending screens. Within-chain only (via `chainSku`, see
   `docs/receipt-format.md`) — useful with one user and zero product mapping.
2. Personal inflation: same basket, now vs. 3/6/12 months ago, from a user's
   own receipts.
3. Product mapping: ~300 staples by hand, then demand-driven from real
   receipts (`services/api`'s matching pipeline, `docs/SPEC.md` §4).
4. Cross-chain comparison + push notifications (Expo Push).
5. Public product pages with price history — only once months of archive
   exist.

## TypeScript naming conventions

Applies everywhere in the monorepo (`apps/*`, `packages/*`, `services/api`):

- `enum` declarations end with `Enum` — `enum VatClassEnum { Standard = 'A', ... }`
- `interface` declarations start with `I` — `interface IProduct { ... }`
- `type` aliases start with `T` — `type TDrizzleDB = PostgresJsDatabase<typeof schema>;`

## UI and theming rules

See `.claude/rules/ui-components.md` (component file organization, React
component structure) and `.claude/rules/theming.md` (the semantic color
token contract shared by `apps/web` and `apps/mobile`) before writing any UI
code in either app.

## Other CLAUDE.md files

- `services/api/CLAUDE.md` — module structure, Drizzle/migration workflow,
  Fastify setup.
- `services/ingest/CLAUDE.md` — archiver/parser split, adapter contract,
  deployment.
- `apps/mobile/CLAUDE.md` points to `apps/mobile/AGENTS.md` (Expo
  freshness warning).
- `apps/web/CLAUDE.md` points to `apps/web/AGENTS.md` (Next.js freshness
  warning, auto-regenerated by `next dev` — don't bother deleting it).
