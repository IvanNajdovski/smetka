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

**Comparison scope, decided 2026-09-24: food and the everyday supermarket
basket — not everything a chain sells.** In scope: food, drinks, alcohol,
coffee/tea, household & cleaning, personal care & cosmetics (which is what
keeps pharmacy chains relevant), baby, pet, tobacco, electronics & appliances
(batteries, bulbs, small appliances — briefly out, moved back in the same day). **Out of scope, kept in
`silver_products` but processed no further** (no subcategory, no gold
cross-chain merge, no brand/image work): clothing & footwear, office &
school supplies, toys, furniture & home decor, kitchen & yard,
automotive & bicycle, and "Other". The list lives
in code as `services/ingest/categorize.py`'s `OUT_OF_SCOPE_MAIN_CATEGORIES`
— that constant is the source of truth, see `services/ingest/CLAUDE.md`'s
"Comparison scope" section for how each pass applies it.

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
  suggests Supabase or email-magic-link/OTP as the fast path. This repo uses
  a self-hosted NestJS auth module against `app_users` (bcrypt via
  `bcryptjs`, JWT via `@nestjs/jwt`) — built (`services/api/src/modules/auth`:
  `register`, `login`, a guarded `GET /auth/me`; see `services/api/CLAUDE.md`
  for the module details). `emailVerified`/`verificationToken` exist on the
  schema but aren't wired to anything yet (no email-sending module) — a
  verify-email flow, `forgot-password`/`reset-password`, and a refresh token
  are all deliberately deferred past this first pass; add them following
  preprop's `apps/api/CLAUDE.md` Auth module section (JWTs carry a `purpose`
  field so one kind of token can't be replayed as another) when the product
  actually needs them.
- **No `packages/config`.** `docs/SCAFFOLD.md` proposes a shared
  eslint/tsconfig/prettier package. Each app instead keeps whatever config
  its own scaffolding tool generated (Nest CLI for `services/api`,
  `create-next-app` for `apps/web`, `create-expo-app` for `apps/mobile`) —
  only `tsconfig.base.json` is actually shared, extended by `packages/*`
  only.
- **`packages/shared` split into `packages/shared-types`, `packages/validation`,
  `packages/api-client`.** `docs/SCAFFOLD.md` proposes one `packages/shared`.
  All three now exist, each following `packages/shared-types`'s
  `package.json`/`tsconfig.json` shape: `packages/shared-types` (domain
  types, see below), `packages/validation` (Zod schemas — `registerSchema`/
  `loginSchema` so far, `packages/validation/src/user.ts`), `packages/api-client`
  (typed fetch client wrapping `fetch`, `ApiClient`/`ApiError`, consumed by
  `apps/web`'s and `apps/mobile`'s `src/api/api-client.ts`; has its own
  vitest specs, `src/*.spec.ts`, excluded from the `tsc` build). Extend `packages/validation` and
  `packages/api-client` in the same change whenever `services/api` grows a
  new route `apps/mobile`/`apps/web` needs to call, rather than having a
  consumer call `fetch` directly.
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
  web/               Next.js (App Router) — landing page + auth (login) for v1
services/
  api/               NestJS + Fastify, Drizzle ORM, Postgres
  ingest/            Python (uv) — daily price-list archiver + parser
packages/
  shared-types/      TS domain types shared by api/web/mobile
  validation/        Zod schemas shared by api/web/mobile
  api-client/         Typed fetch client (web/mobile -> services/api)
docs/
  SPEC.md            original product/technical brief
  SCAFFOLD.md         original scaffolding brief (build order, repo layout)
  receipt-format.md  Macedonian fiscal receipt layout (QR + OCR body)
  tasks/             briefs for Claude Code cloud sessions; delete one once
                     its work has merged (git keeps it)
```

## Commands

Root-level (Turbo-orchestrated across `apps/*`, `packages/*`, `services/api`):

```
pnpm install          # install and link the workspace
pnpm dev               # turbo run dev — starts api/web/mobile dev servers
pnpm build             # turbo run build
pnpm run lint          # turbo run lint
pnpm run typecheck     # turbo run typecheck (packages/* and apps/mobile define this script)
pnpm run test          # turbo run test
pnpm db:up              # docker compose up -d — local Postgres for services/api
pnpm db:down            # docker compose down
pnpm db:snapshot         # scripts/db-snapshot.sh — pg_dump to data/db-snapshots/
pnpm db:restore -- <file> # scripts/db-restore.sh — restore a snapshot (destructive)
```

Use `pnpm --filter <package-name> <script>` to target one workspace member
(names: `api`, `web`, `mobile`, `@smetka/shared-types`, `@smetka/validation`,
`@smetka/api-client`), e.g.
`pnpm --filter api db:migrate`. See `services/api/CLAUDE.md` for
`services/api`-specific commands (`db:*`, the required `.env`).

`services/ingest` is separate — see `services/ingest/CLAUDE.md` and its
`README.md` (`uv sync`, `uv run archiver.py`).

## Database snapshots — write, confirm, back up

**Every costly data-producing run (a full/partial ingest —
`archiver.py`/`parse.py` — a `build_silver_products.py`/`build_gold_products.py`
matching pass, or anything else that's slow/expensive to reproduce: hits
live external sites, burns LLM API quota, or just takes real wall-clock
time) is not done when the script exits 0. It's done after all three of
these, in order:**

1. **Write** — run the step.
2. **Confirm** — actually query Postgres for the row counts you expect
   (`select count(*) from price_observations`, etc.) before believing the
   run worked. A clean exit code is not confirmation that data landed, and
   "the docs say this ran before" is not confirmation it's in *this*
   database right now — check directly, every time, in this repo.
3. **Back up** — `pnpm db:snapshot` immediately, before doing anything else
   (starting the next chain, moving to unrelated work, ending the session).
   Not deferred to "later" or "after the full pipeline finishes" — snapshot
   after each costly step lands, so a partial run is never one crash away
   from being fully unrecoverable.

Not needed for routine schema migrations (already reproducible from
`services/api/drizzle/`) or day-to-day app development — this is
specifically about data that's expensive or impossible to regenerate.

**Why this exists**: a prior session ran the full ingest pipeline end to
end — archiver, parser, and a partial `llm_match.py` pass against
Gemini — and documented real results in this file and
`services/ingest/CLAUDE.md` (2,708,058 `price_observations` rows, 26,233
LLM-matched aliases, etc.), but never confirmed those rows were in *this*
repo's actual Postgres and never snapshotted them. That session's
environment didn't persist back to this working directory, so a later
session found the local Postgres completely empty — only the raw archived
files under the gitignored `data/archive/` (non-empty by luck, since
`archiver.py` writes there) and the documentation survived. Compounding it:
a follow-up ingest re-run in *this* environment (`seed_stores.py` + `parse.py`
against the already-archived files) also went un-snapshotted for over ten
minutes of real work before this rule was written down — confirm-and-back-up
has to happen close to the write, not as a thing to get around to.

`scripts/db-snapshot.sh` runs `docker compose exec postgres pg_dump` into a
timestamped (`smetka-<UTC-timestamp>.dump`, sortable/unambiguous) custom-format
file under `data/db-snapshots/` (gitignored, same as `data/archive/` — these
are large binary dumps, never commit them), plus a `.info.txt` sidecar next
to it recording the date/time (UTC and local), git commit, and a live row
count per key table — that sidecar *is* the "confirm" step's output, so a
later read of `data/db-snapshots/` shows what was actually in the database
at snapshot time without having to restore it first.
`scripts/db-restore.sh <file>` restores one back in (`pg_restore --clean
--if-exists` — drops and recreates every object in the `smetka` database
first, so treat it as destructive to whatever's currently there). Neither
script uploads anywhere; if snapshots need to survive a machine wipe (not
just a session), copy `data/db-snapshots/` somewhere durable yourself — the
script's job is just making the snapshot easy and consistent to take.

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
`IFiscalDevice` (`chain.ts`); `IProduct`, `IProductAlias`, `ICategory`,
`ICategoryAlias`, `ProductUnitTypeEnum`, `ProductAliasSourceEnum`
(`product.ts` — `ICategory`/`ICategoryAlias` added 2026-08-31, not a fixed
enum by design, see `services/ingest/CLAUDE.md`'s `categorize.py` section);
`IPriceObservation` (`price.ts`) — the irreplaceable asset described in
`docs/SPEC.md` §4/`docs/SCAFFOLD.md` §4; `IBrand`, `IBrandProduct`, `IManufacturer` (`brand.ts` — manufacturers added
2026-09-27, the company behind a brand, see `services/api/CLAUDE.md`);
`IAppUser` (`user.ts`, deliberately
excludes `passwordHash`/`verificationToken`, same public/auth-only split as
preprop's `IUser`); `IReceipt`, `IReceiptLine`, `ReceiptParseStatusEnum`,
`VatClassEnum` (`receipt.ts`, see `docs/receipt-format.md`); `IUserProductStat`,
`INotificationLogEntry` (`stat.ts`).

### services/api (NestJS + Fastify + Drizzle)

Modules: `auth`, `receipts` (upload, list, spending), `watchlist`, the admin
`catalog-admin`/`chains-admin`/`quality-review` endpoints behind `apps/web`'s
`/admin` pages, `merge-review`/`category-review` (kept without a web page),
`health`, and `ingest-scheduler` (spawns `services/ingest`'s daily jobs). See
`services/api/CLAUDE.md` for each module, the Drizzle/migration workflow
(migrations don't yet reproduce the real schema) and the Fastify/ESM
gotchas.

### services/ingest (Python, uv)

The data pipeline: archive every chain's daily price lists, parse them into
`price_observations`, then build `silver_products` (per-chain listings with
brand, size and category, via LLM) and `gold_products` (one product across
chains). 13 MK sources (9 grocery chains, the Zegin, Viola and Eurofarm
pharmacies, and the dm.mk drugstore via OCR), plus separate Serbia (`rs_*`)
and Croatia (`hr_*`) price tables. See `services/ingest/CLAUDE.md` for how
each stage works and its gotchas, and `services/ingest/README.md` for
commands.

### apps/web (Next.js — landing page + auth for v1)

Static marketing page (`src/app/page.tsx`) plus a login flow
(`src/app/login/page.tsx`) against `services/api`'s auth module. Tailwind
v4, CSS-first config in `src/app/globals.css` — see `.claude/rules/theming.md`
for the token contract before touching any color. Follows preprop's
`apps/web` component/context conventions (`.claude/rules/ui-components.md`)
now that a real component tree exists:

- `components/inputs/{base-input,form-field,form-banner}`,
  `components/buttons/{link-button,submit-button}`,
  `components/indicators/skeleton` — the `Base*`/`Form*` input-primitive
  split from `.claude/rules/ui-components.md`, built on `@headlessui/react`
  as preprop's does.
- `components/layouts/{header,auth-shell,bg-glassmorphism}` — `Header` reads
  `useAuth()` and is rendered per-page (not in the root layout), same as
  preprop, since a page like `/login` uses `AuthShell` instead of the
  marketing chrome. `AuthShell` deliberately drops preprop's `OpsBoard` (that
  panel is preprop-specific marketing content) but keeps
  `BgGlassmorphism`.
- `components/forms/login-form` — `react-hook`-free, schema-driven via
  `hooks/use-form-submit` (parses with a `@smetka/validation` Zod schema,
  calls a react-query mutation, maps Zod/API errors to field/form-level
  messages). Unlike preprop's version, `useFormSubmit`'s field-name type is
  *derived* from the input schema (`Extract<keyof TInput, string>`) rather
  than being its own explicit type parameter — TypeScript doesn't infer a
  trailing type parameter from call arguments once an earlier one is given
  explicitly, so preprop's `useFormSubmit<TLoginFieldName>(...)` call shape
  doesn't typecheck here; call sites here pass no explicit type arguments at
  all, letting `TInput`/`TOutput`/the field-name type all infer from
  `schema`/`mutateAsync`.
- `context/auth` (`AuthProvider`/`useAuth`) — same `useSyncExternalStore`
  hydration-safe pattern as preprop for reading the access token from
  `localStorage` (`utils/services/session.services.ts`) without an SSR
  mismatch, but no refresh-token scheduling: this pass's backend only issues
  a single access token (no `/auth/refresh`), so an expired token just fails
  the `/auth/me` query and the header falls back to "Log in" — add refresh
  only once the backend grows a refresh-token endpoint (see the Auth
  decisions note above).
- `api/api-client.ts` instantiates `@smetka/api-client`'s `ApiClient` with
  `NEXT_PUBLIC_API_URL` (`.env.local`; defaults to `http://localhost:3001`) and a
  `getAuthToken` reading from `session.services.ts`; `api/services/auth` and
  `api/queries/auth` are the service/react-query-hook layers preprop splits
  into, `components/providers/providers.component.tsx` wires
  `QueryClientProvider` + `AuthProvider` (no `ThemeProvider`/`ModalProvider`
  yet — see `.claude/rules/theming.md`'s "no manual toggle yet" note, still
  true here).

Signup page (`src/app/signup/page.tsx`, `components/forms/signup-form`) is
built the same way as login: `registerSchema` + `useRegisterMutation`.
`POST /auth/register` returns the public user, not a token, so
`auth.service.ts`'s `register` logs in right after and returns the access
token (login's `onSuccess` path is reused). A 409 ("Email already
registered") is shown as a field error on email. `/login` and `/signup`
link to each other via `AuthShell`'s `footer`, and the header shows
"Sign up" beside "Log in" when signed out. The optional `homeCity` field
isn't in the form yet.

### apps/mobile (Expo — the primary app)

Expo SDK 57 (managed, development build — not Expo Go), TypeScript,
Expo Router (`src/app`), styled with NativeWind (Tailwind for React Native) —
see `.claude/rules/theming.md` for the token contract (same variable names
as `apps/web`, different runtime) and `.claude/rules/ui-components.md` for
component organization. **Build order step 1 is built (2026-10-01)**:
email/password login + register (token in `expo-secure-store`,
`AuthProvider`/`useFormSubmit` mirroring `apps/web`), receipt capture
(QR via `expo-camera`, body photo, on-device OCR via ML Kit, review, upload
to `POST /receipts`, retake on `total_mismatch`), a paginated receipts
list, receipt detail, and a simple spending screen (monthly totals, top
products). **Never run on a device yet** — bundling, prebuild and
autolinking were checked, a native compile wasn't. Two known risks, both
documented in `apps/mobile/CLAUDE.md`: expo-camera only gives the QR as a
decoded string (no raw bytes), and ML Kit's on-device OCR is Latin-only
while the receipt's total/date markers are Cyrillic.
`apps/mobile/CLAUDE.md` has the architecture, the OCR library choice and
how to make a dev build; it also includes `apps/mobile/AGENTS.md`, which
flags that Expo has changed significantly since older training data.

## Build order

Per `docs/SCAFFOLD.md` §8 — scaffolding is done (everything above):

0. **Archiver, seeding and parsing: done, verified against real data.**
   `services/ingest/run_daily.py` (archive -> reseed stores -> parse) covers
   Vero, KAM, Ramstore, Kipper, Stokomak, Zito, Zurmarket, Dim, Spar, the
   Zegin/Viola/Eurofarm pharmacies and dm.mk. `services/api`'s
   `IngestSchedulerModule` runs it daily at 10:35 and the Serbia pull at
   11:15, only while `services/api` is running (no production deployment
   yet); the gold pipeline runs from `run_gold_daily.sh`. Still to do:
   backfilling KAM from 2025-04-18, Tinex/Kitgo (not investigated). Chain
   details, real numbers and past incidents: `services/ingest/CLAUDE.md` and
   its git history. No two chains have shared code unless they share a
   hosting platform; verify a new chain live.
**Auth (`services/api`'s auth module + `apps/web`'s login page) was built
out of order relative to this list** — receipt capture (step 1) needs an
authenticated user to attach receipts to regardless of platform, so it was
pulled forward rather than waiting for a numbered step of its own. See the
Auth decisions note above and `services/api/CLAUDE.md`/this file's
`apps/web` section for what's built vs. deferred (no
email-verify/password-reset flow yet).
1. Receipt capture (QR + on-device OCR) in `apps/mobile` -> `receipts`,
   `receipt_lines`; spending screens. Within-chain only (via `chainSku`, see
   `docs/receipt-format.md`) — useful with one user and zero product mapping.
   **Built 2026-10-01** (see the `apps/mobile` section above), plus
   `GET /receipts`, `GET /receipts/:id` and `GET /receipts/spending` in
   `services/api`. Not yet verified against a real receipt or on a real
   device.
2. Personal inflation: same basket, now vs. 3/6/12 months ago, from a user's
   own receipts.
3. Product mapping: ~300 staples by hand, then demand-driven from real
   receipts (`services/api`'s matching pipeline, `docs/SPEC.md` §4).
4. Cross-chain comparison + push notifications (Expo Push).
5. Public product pages with price history — only once months of archive
   exist.

## Tests and CI

`.github/workflows/ci.yml` runs on every push and pull request, two jobs:

- **node**: `pnpm install --frozen-lockfile`, `build`, `lint`, `typecheck`,
  `test` (Node 22; pnpm version from `packageManager`). `services/api`'s
  specs mock the database, so this job has no Postgres.
- **python**: `uv sync --frozen` + `uv run pytest` in `services/ingest`, with
  a `postgres:17-alpine` service container and `services/api/drizzle/*.sql`
  applied by `psql`, `DATABASE_URL` pointing at it. Without that database the
  DB-backed tests (`quality_checks`, brand alias cache) skip locally, never
  fail; in CI a skip means the setup broke, so read the `-rs` output.

No secrets, no LLM or provider calls: every test passes offline. Locally:
`cd services/ingest && uv run pytest` (set `DATABASE_URL` to a throwaway
Postgres with the migrations applied to include the DB tests).

`services/ingest/tests/` also holds table-driven unit tests for the small pure
functions most past bugs lived in: per-chain `_num` number formats
(`test_number_parsing.py`), `normalize.parse_size` (`test_normalize_size.py`),
`name_from_raw`/`build_canonical_name` (`test_naming.py`),
`_same_listing`/`parse_response` (`test_gold_listing.py`), and
`_embedded_error_code`/`is_grounded` (`test_llm_helpers.py`). When a bug is fixed in one of these, add the real
example to its table. Where code disagrees with what `services/ingest/CLAUDE.md`
describes, the test is `xfail(strict=True)` with the reason: fix the code, then
remove the marker.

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
