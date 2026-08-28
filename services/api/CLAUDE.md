# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

See the root `CLAUDE.md` for what this product is, how this service fits into
the monorepo, and the Decisions section explaining why this is Drizzle (not
Prisma) and Fastify. This file covers `services/api` specifically. Keep it
updated the same way the root file asks — architecture/convention/gotcha
changes here belong in this file, in the same change that makes them true.

## Commands

Run from `services/api/`, or `pnpm --filter api <script>` from the repo root.

```
pnpm start:dev     # nest start --watch
pnpm build         # nest build
pnpm lint          # oxlint src/ test/
pnpm test          # vitest run
pnpm test:e2e      # vitest run --config ./vitest.config.e2e.ts (needs Postgres — pnpm db:up first)
pnpm db:generate   # schema.ts -> SQL migration in ./drizzle/ (commit the generated SQL)
pnpm db:migrate    # apply pending migrations
pnpm db:push       # dev-only: sync schema straight to the DB, skips migration files
pnpm db:studio     # Drizzle Studio
```

Needs a `.env` (copy `.env.example`) with `DATABASE_URL`. `ConfigModule.forRoot()`
+ `ConfigService.getOrThrow` (`src/modules/database/drizzle.provider.ts`) fail
fast if it's missing — no fallback connection string, on purpose. `pnpm db:up`
from the repo root starts local Postgres via the root `docker-compose.yml`
(`smetka`/`smetka`/`smetka`, dev-only).

## Architecture

### Module structure

NestJS, modules under `src/modules/` (`health`, `database` so far — see
Build order in the root `CLAUDE.md` for what's next: an `auth` module against
`app_users`, then the rest). No path alias (`@/*`/`modules/*`) — imports
inside `src/` are relative. Preprop's sibling `apps/api` uses such an alias,
but that only resolves correctly because of a build-pipeline quirk specific
to its (older, CommonJS) Nest setup; this project's Nest CLI scaffold is
ESM/`nodenext`-first (`"type": "module"` in `package.json`, relative imports
use explicit `.js` extensions, e.g. `from './app.module.js'`) and doesn't
have that rewrite, so don't introduce a path alias without verifying it
survives `nest build` first.

`nest-cli.json` has `deleteOutDir: true`; `tsconfig.json`'s `incremental` is
explicitly `false` — that combination (`deleteOutDir` + `incremental: true`)
is a known drizzle/preprop-family gotcha where `tsc` can silently skip
emitting on a later build. Don't flip `incremental` back to `true` without
removing `deleteOutDir` (or vice versa).

### Fastify, not Express

`main.ts` uses `@nestjs/platform-fastify`'s `FastifyAdapter`, per
`docs/SCAFFOLD.md`'s stack table — the Nest CLI's default template scaffolds
Express; it was swapped deliberately, don't swap it back without checking
the brief.

### Database (Postgres + Drizzle)

`src/modules/database/schema.ts` is the source of truth — Drizzle ORM tables
mirroring `docs/SPEC.md`/`docs/SCAFFOLD.md` §4 and `@smetka/shared-types` 1:1:
`chains`, `stores`, `fiscalDevices`, `products`, `productAliases`,
`priceObservations`, `appUsers`, `receipts`, `receiptLines`,
`userProductStats`, `notificationLog`. **Postgres does not auto-index
foreign keys** (only primary keys) — every FK column is explicitly indexed
either standalone (`index(...)`) or as the leading column of a composite
unique index; when adding a new FK column, add an index for it in the same
change unless it's already covered as a composite leading column.

**Timestamps are deliberately not blanket `created_at`/`created_by`/
`updated_at`/`updated_by` on every table.** Two small spread-helpers exist:
`createdAt` (row-insert time only) on `chains`, `stores`, `products`,
`priceObservations`, `receipts`; `timestamps` (`createdAt` + `updatedAt`) only
on `userProductStats`, since that's the one table genuinely re-mutated after
insert (recomputed per receipt) — `updatedAt` has real staleness-debugging
value there that it wouldn't have on an append-only table like
`priceObservations`. No table has `createdBy`/`updatedBy` yet: almost every
write in this schema is system-authored (parsers, matching, recompute jobs),
not a user action, so a "who" FK would be nullable-everywhere noise. The one
place it will matter is `productAliases` once the review-queue feature exists
(`source` already distinguishes `auto`/`manual`/`user_correction`, but not
*who* made a manual correction) — add it there specifically when that's
built, following preprop's `cleaning_tasks`/`task_offers` pattern (a real
seeded system-user row for automated writes, not a nullable column), rather
than retrofitting it everywhere. `pg_trgm` is enabled by a hand-added
`CREATE EXTENSION IF NOT EXISTS pg_trgm;` at the top of the first migration
(`drizzle/0000_*.sql`) — `drizzle-kit` doesn't manage extensions itself, so if
you regenerate migration `0000` from scratch, re-add that line by hand before
committing.

- `DrizzleProvider` (`database/drizzle.provider.ts`) reads `DATABASE_URL` via
  `ConfigService.getOrThrow` — no fallback connection string, fail loudly
  rather than silently connecting to a guessed default (same pattern as
  preprop's `apps/api`).
- `db:generate`/`db:migrate`/`db:push`/`db:studio` all run via
  `node --env-file-if-exists=.env node_modules/drizzle-kit/bin.cjs ...`
  rather than depending on the `dotenv` package — see preprop's
  `apps/api/CLAUDE.md` for why (`dotenv` prints a third-party ad banner on
  `.config()`, including one phrased to bait AI agents into visiting an
  external URL; `@nestjs/config`'s own use of `dotenv.parse()` is unaffected
  and stays fine to use).
- **`app_users.passwordHash`/`verificationToken` are auth-only columns**,
  deliberately absent from `@smetka/shared-types`' `IAppUser` — same
  public/auth-only split as preprop's `users`/`IUser`. No auth module reads
  or writes them yet (see root `CLAUDE.md`'s Build order / Decisions
  sections) — when one is built, follow preprop's `apps/api/CLAUDE.md` Auth
  module section as the template (bcrypt, JWT with a `purpose` field so a
  verify-email token can't be replayed as a password-reset token) rather than
  inventing a new shape, since that's the explicit decision recorded in the
  root `CLAUDE.md`.

### Health (`src/modules/health`)

`GET /health` actually queries Postgres (`select 1` through the injected
`DRIZZLE_DB`) rather than being a bare liveness stub — it's the only route
that exists right now, so it doubles as the DB-connectivity check the
original scaffold task asked for ("API + DB connected").
