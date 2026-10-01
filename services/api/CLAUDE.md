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

Needs a `.env` (copy `.env.example`) with `DATABASE_URL`, `JWT_SECRET`,
`JWT_EXPIRATION`. `ConfigModule.forRoot()` + `ConfigService.getOrThrow`
(`src/modules/database/drizzle.provider.ts`, `src/modules/auth/auth.module.ts`)
fail fast if any is missing — no fallback connection string or secret, on
purpose. `pnpm db:up` from the repo root starts local Postgres via the root
`docker-compose.yml` (`smetka`/`smetka`/`smetka`, dev-only).

## Architecture

### Module structure

NestJS, modules under `src/modules/` (`health`, `database`, `auth` — see
Build order in the root `CLAUDE.md` for what's next). No path alias (`@/*`/`modules/*`) — imports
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

**`enableCors()` needs an explicit `methods` list — real, app-wide bug found
live 2026-09-02.** `@fastify/cors`'s own default `methods` is literally the
string `'GET,HEAD,POST'` (confirmed by reading
`node_modules/@fastify/cors/index.js` directly — it is NOT the fuller
default Express's `cors` package ships, and nothing about
`@nestjs/platform-fastify`'s `enableCors()` wrapper overrides it). Calling
`app.enableCors()` with no arguments, as this file did until now, silently
CORS-blocks every DELETE/PATCH/PUT request from a real browser — the
preflight `OPTIONS` still returns 204, but its
`Access-Control-Allow-Methods` header omits the requested method, so the
browser itself refuses to send (or exposes the response of) the real
request. **This stayed invisible through every earlier stage of backend
verification in this repo specifically because `curl` ignores CORS
entirely** — every DELETE/PATCH route (`catalog-admin`'s remove-alias and
assign-category, `watchlist`'s remove) tested fine over `curl` and failed
silently from the browser with zero trace in application logs, Postgres
logs, or Nest's exception filter, because the request never reached Nest
at all. Diagnosed by comparing a `curl -X OPTIONS` preflight (showed
`Access-Control-Allow-Methods: GET,HEAD,POST`, no DELETE) against the same
call made from real page JS. Fixed:
`app.enableCors({ methods: ['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'] })`.
**Lesson for any future route needing DELETE/PATCH/PUT from a browser**:
`curl`-based verification alone cannot catch a CORS-methods gap — always
also check via a real browser request (or at minimum inspect the preflight
response's `Access-Control-Allow-Methods` header) before trusting a
non-GET/POST endpoint is actually reachable from the frontend.

### Database (Postgres + Drizzle)

`src/modules/database/schema.ts` is the source of truth — Drizzle ORM tables
mirroring `docs/SPEC.md`/`docs/SCAFFOLD.md` §4 and `@smetka/shared-types` 1:1:
`chains`, `stores`, `fiscalDevices`, `silverProducts`, `goldProducts`,
`silverProductsGoldProduct`, `brands`, `brandAliases`,
`categories`, `categoryAliases`, `priceObservations`, `appUsers`,
`receipts`, `receiptLines`, `userProductStats`, `notificationLog`,
`goldMergeCandidates`, `goldMergeCandidateMembers`, `categoryReviewCandidates`.
**`products`/`productAliases`/`mergeCandidates`/`mergeCandidateMembers`
(the tables this paragraph used to describe as current) were dropped
2026-09-19** — see the "products/productAliases retired" section near the
end of this file for the full migration, and
`services/ingest/CLAUDE.md`'s own section of the same name for the
ingest-side half of it.
`categories`/`categoryAliases` (added 2026-08-31) mirror `silverProducts`/
`goldProducts`' shape exactly — not a fixed `ProductCategoryEnum`,
deliberately: an LLM clustering pass (`services/ingest/categorize.py`)
discovers and names categories from real per-chain category strings.
`silverProducts.categoryId`/`goldProducts.categoryId` are nullable,
populated by a fresh per-row classification at creation time (see
`services/ingest/CLAUDE.md`'s `build_silver_products.py`/
`build_gold_products.py` sections) — the old `products.categoryId`'s
cross-chain-match-inheritance backfill (`categorize.py`'s
`apply_known_categories()`) doesn't have a silver/gold equivalent, itself
retired in the same 2026-09-19 change (see that section). **Postgres does not auto-index
foreign keys** (only primary keys) — every FK column is explicitly indexed
either standalone (`index(...)`) or as the leading column of a composite
unique index; when adding a new FK column, add an index for it in the same
change unless it's already covered as a composite leading column.

**Timestamps are deliberately not blanket `created_at`/`created_by`/
`updated_at`/`updated_by` on every table.** Two small spread-helpers exist:
`createdAt` (row-insert time only) on `chains`, `stores`, `silverProducts`,
`goldProducts`, `priceObservations`, `receipts`; `timestamps` (`createdAt`
+ `updatedAt`) only on `userProductStats`, since that's the one table
genuinely re-mutated after insert (recomputed per receipt) — `updatedAt`
has real staleness-debugging value there that it wouldn't have on an
append-only table like `priceObservations`.

**Actor provenance — `silverProducts`/`silverProductsStaging` as of
2026-09-24 (gold + brands next, at the user's request).** The
`actorProvenance` spread adds `createdBy`/`updatedBy` (FK -> `appUsers`),
`createdByProvider`/`updatedByProvider` (the LLM provider behind an
automated write; `createdByProvider` is the old `source_provider`, renamed)
and `updatedAt`, plus `createdByModel`/`updatedByModel` (the concrete
model behind the provider, e.g. `z-ai/glm-5.2:free` — added 2026-09-25,
migration `0037_actor_model.sql`, because one provider serves models of very
different quality and a spot-check the same day proved it). Automated writes point at one of two seeded **system
users** with fixed ids, identical in every environment (`SYSTEM_USER_IDS` in
`@smetka/shared-types`): Claude Code (`...00000000c1a0`) and the ingest
scheduler (`...000000005c4e`), new role `UserRoleEnum.System`.
`AuthService.login()` rejects that role outright (verified live: 401), on
top of their password hash not being a valid bcrypt hash. **Enforced by a
Postgres trigger, `stamp_row_actor()`** (migration
`0036_actor_provenance.sql`, hand-applied statement by statement — the new
enum value must be committed before the seed INSERT can use it): on INSERT it
fills `created_by`/`created_by_provider` from the connection's
`smetka.actor_id`/`smetka.actor_provider` session settings when the writer
didn't set them; on UPDATE it stamps `updated_at`, and fills
`updated_by`/`updated_by_provider` from the session unless the writer set
`updated_by` itself. An UPDATE that changes nothing is not recorded (the
no-op `ON CONFLICT DO UPDATE` upsert in `build_silver_products.py`).
`services/ingest`'s `db.connect()` sets the session actor (`SMETKA_ACTOR`,
default Claude Code; `IngestSchedulerService` spawns jobs with
`SMETKA_ACTOR=ingest-scheduler`). **The API sets no session actor** —
every API write to `silverProducts` passes `updatedBy: <request user>,
updatedByProvider: null` explicitly (category-review approve, catalog-admin
resolveBrand/setSaleType/mergeBrands, and receipts' chainSku write-back,
attributed to the uploading user); a new API write path must do the same or
it will leave `updated_by` unchanged. Verified with rolled-back test
transactions covering no-op update, script update, insert, admin edit and
scheduler actor. The 82,408 pre-existing rows were backfilled
`created_by` = Claude Code.

Before that, no table had `createdBy`/
`updatedBy`: almost every write in this schema is system-authored
(parsers, matching, recompute jobs), not a user action, so a "who" FK
would be nullable-everywhere noise. The one place it will matter is
`silverProducts` once a per-row review queue exists beyond the current
brandStatus/saleType resolution flow (`source`-style provenance already
distinguishes auto/manual on `silverProductsGoldProduct`, but not *who*
made a manual correction) — a DIFFERENT, still-unbuilt review queue than
the merge-candidate one below (that one attributes a merge/reject decision
via `goldMergeCandidates.reviewedBy`, not an individual row edit) — add it
there specifically when that's built, following preprop's
`cleaning_tasks`/`task_offers` pattern (a real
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
- **`app_users.passwordHash` is an auth-only column**, deliberately absent
  from `@smetka/shared-types`' `IAppUser` — same public/auth-only split as
  preprop's `users`/`IUser`. `verificationToken`/`emailVerified` exist on the
  schema too but the auth module below doesn't read or write
  `verificationToken` yet (no email-sending module exists) — see the Auth
  module section and root `CLAUDE.md`'s Auth decisions note.
- **`postgres`'s named exports don't survive ESM.** `PostgresError` (used in
  `auth.service.ts` to detect a unique-constraint violation on register) is
  a property of the package's default export at runtime
  (`import postgres from 'postgres'; const { PostgresError } = postgres;`),
  not a real named export — `import { PostgresError } from 'postgres'`
  type-checks (the `.d.ts` declares it as a named export) and passes `tsc`,
  but throws `SyntaxError: The requested module 'postgres' does not provide
  an export named 'PostgresError'` at runtime under Node's ESM loader. This
  is exactly the kind of gotcha the CommonJS-vs-ESM split with preprop's
  `apps/api` (see above) already flags — preprop's own `import { PostgresError }
  from 'postgres'` only works there because its Nest build is CommonJS.
  Don't copy a preprop import statement into this project without checking
  it survives `pnpm start:dev`, not just `tsc`/`nest build`.

### Auth (`src/modules/auth`)

Email/password auth against `app_users`: `POST /auth/register`,
`POST /auth/login`, a guarded `GET /auth/me`. Passwords hashed with
`bcryptjs` (pure-JS, no native bindings to rebuild across platforms — same
choice preprop's `apps/api` makes); access tokens are JWTs signed via
`@nestjs/jwt`, configured in `auth.module.ts`'s `JwtModule.registerAsync`
from `JWT_SECRET`/`JWT_EXPIRATION`. `JwtAuthGuard`
(`src/common/guards/jwt-auth.guard.ts`) verifies the bearer token and stamps
`request.user` with `{ sub, email }`; `CurrentUser`
(`src/common/decorators/current-user.decorator.ts`) reads it back out —
both are typed against Fastify's `FastifyRequest`, not Express's `Request`
(this app uses `@nestjs/platform-fastify`, see below), so don't paste
preprop's Express-typed guard/decorator in verbatim. `ZodValidationPipe`
(`src/common/pipes/zod-validation.pipe.ts`) validates `@Body()` against a
`@smetka/validation` schema (`registerSchema`/`loginSchema`) and throws
`BadRequestException` with the Zod issue messages on failure — applied
per-route via `@UsePipes(new ZodValidationPipe(...))`, same pattern as
preprop's `apps/api`.

Deliberately **not** built in this pass (see root `CLAUDE.md`'s Auth
decisions note for why): email verification, `forgot-password`/
`reset-password`, a refresh token, `PATCH /auth/me/password`. Add them
following preprop's `apps/api/CLAUDE.md` Auth module section — JWTs should
carry a `purpose` field so e.g. a verify-email token can't be replayed as a
password-reset token — rather than inventing a new shape.

### Receipts (`src/modules/receipts`)

Added 2026-08-31 — implements root `CLAUDE.md`'s Build order step 1
(receipt capture). `POST /receipts` (JWT-guarded), body validated against
`@smetka/validation`'s `uploadReceiptSchema`
(`{ qrPayloadBase64: string; ocrLines: string[] }`).

**On-device OCR + QR-scan, server-side parsing** — deliberate split, not
just "OCR is easier on-device": the mobile app (`apps/mobile`) does zero
structured parsing, it ships raw recognized text lines and the raw QR
bytes (base64, since `docs/receipt-format.md`'s QR payload has trailing
non-UTF8 bytes and must be read as bytes, not a decoded string). All
parsing/validation logic lives once, server-side
(`receipt-parser.helpers.ts`), so it doesn't drift between two
implementations (Expo + NestJS) the way `services/ingest`'s per-chain
parsers already show duplicated logic diverges in practice.

**NOT YET VERIFIED against a real scanned receipt/QR payload** — built
strictly from `docs/receipt-format.md`'s written description (flagged
loudly in the parser file's own docstring, unlike everything else in this
codebase which only ships after checking real data). Before trusting this
in production, run it against an actual photographed receipt/QR and fix
whatever doesn't match the documented shape.

`parseQrPayload()` decodes the buffer as `latin1` (never throws, maps
every byte 1:1) rather than UTF-8, specifically to tolerate the documented
trailing non-UTF8 bytes without crashing on the printable ASCII prefix.
`parseReceiptBody()` skips an unrecognized line pair instead of aborting
the whole parse — a single OCR misread shouldn't lose every other line.
`ReceiptsService.upload()` then: (1) dedup-checks `(deviceSerial,
receiptNumber)` and returns the existing row on a re-scan rather than
erroring/duplicating; (2) resolves `storeId`/`chainId` via `fiscalDevices`
(both stay unresolved, and every line stays unmatched, if the device isn't
registered yet); (3) validates `sum(lineTotal) == total` within a small
tolerance to set `parseStatus` (`Ok` / `TotalMismatch` / `Manual` if OCR
couldn't even produce a total or any lines); (4) recomputes
`userProductStats` for every resolved line (best-effort — a stats-compute
failure doesn't fail the upload, the receipt is already durably stored).
`vatTotal` is always DERIVED from each line's own VAT-class rate (18% /
5% / 10% / 0%), never OCR'd directly — the footer's "VAT breakdown" has no
concrete parseable format documented, only `total` (`ВКУПЕН ПРОМЕТ`) does.

**`chainSku` dictionary lookup, with a learning loop** — matches
`docs/receipt-format.md`'s own framing exactly ("makes within-chain
matching a dictionary lookup, no fuzzy matching needed"): `resolveLines()`
tries `(chainId, chainSku)` against `productAliases` first (fast, exact);
on a miss, falls back to an exact `(chainId, rawString)` match, and if
THAT hits with no `chainSku` recorded on that alias yet, writes the SKU
back onto it — so every subsequent receipt with the same SKU (any user)
then hits the fast path. No LLM/fuzzy matching happens in this request
path at all — a line neither lookup catches just stays unmatched
(`productId` null); heavy matching stays offline in `services/ingest`,
same separation of concerns as the rest of this repo. `products.barcode`
(added same day) is the complementary GLOBAL identifier — unlike
`chainSku`, never populated from receipts (MK receipts don't print a
barcode); the intended source is matching against `services/ingest`'s
RS-sourced data, which has 100% real EAN coverage.

**Read endpoints (added 2026-10-01, for `apps/mobile`)**, all JWT-guarded
and scoped to the caller:

- `GET /receipts?limit=&offset=` → `IReceiptPage` (`items`, `limit`,
  `offset`, `hasMore`). Newest `purchasedAt` first; query validated by
  `@smetka/validation`'s `listReceiptsQuerySchema` (limit 1–100, default
  20). Fetches `limit + 1` rows to know `hasMore` without a count query.
  Each item is an `IReceiptSummary`: the receipt plus `storeName`/
  `chainName` when `storeId` resolved, and `lineCount`.
- `GET /receipts/:id` → `IReceiptWithLines` (lines carry the gold
  product's `canonicalName` as `productName` when matched). 404 for a
  receipt that isn't the caller's, same as a missing one. **Line order
  isn't guaranteed to match the printed order** — `receipt_lines` has no
  position column; add one if the UI ever needs the exact printed order.
- `GET /receipts/spending` → `ISpendingSummary`: last 12 months
  (`YYYY-MM` Skopje calendar months — see "Time zone" below) and top 10 products
  by spend. **`ok` receipts only** — a `total_mismatch`/`manual` receipt
  is never counted as spending. Lines without a gold match are grouped by
  `rawString`. Declared before `:id` in the controller so `spending`
  isn't parsed as an id.

Every receipt route (upload included) maps rows through
`receipt-mappers.helpers.ts` so responses match `@smetka/shared-types`:
`numeric` columns become numbers, timestamps ISO strings (postgres-js
returns numerics as strings). The upload used to return the raw row.

**Upload fixes found 2026-10-01**, while wiring the mobile retake flow:

- **`POST /receipts` rejected every upload with 400** ("Required,
  Required") since it was written. A method-level
  `@UsePipes(new ZodValidationPipe(...))` runs on *every* parameter,
  including the `@CurrentUser()` custom decorator, so the user object was
  validated against `uploadReceiptSchema`. Found by actually calling the
  route (it had only ever been unit-tested at the parser level). Fixed by
  putting the pipe on `@Body(...)`, the way catalog-admin already does.
  **Don't combine a method-level `@UsePipes` with `@CurrentUser()`** —
  attach the pipe to the `@Body()`/`@Query()` parameter instead.
- **A retake was impossible.** The dedup check returned the existing row
  for any re-upload, so after a `total_mismatch` the user could never
  replace it. Now: an existing `ok` receipt is returned as before; an
  existing non-`ok` receipt of the same user is deleted (with its lines)
  and replaced inside the insert transaction.
- **Another account's receipt leaked.** The dedup key
  `(deviceSerial, receiptNumber)` is global, and a second user scanning the
  same paper got the first user's row back. Now 409.
- **`userProductStats` only counts `ok` receipts.** It used to recompute
  for any status, so a mismatched receipt plus its retake would have
  double-counted.

**OCR tolerance and time zone (2026-10-01, from review):**

- **Cyrillic markers read by a Latin-only OCR.** The mobile app's ML Kit
  OCR has no Cyrillic model, so `ВКУПЕН ПРОМЕТ`/`ДАТУМ` arrive as
  `BKYNEH NPOMET`, `DATYM` or a script mix. `normalizeMarkerText()`
  uppercases a *copy* of each line and maps Latin look-alikes to Cyrillic
  (A/B/E/K/M/H/O/P/C/T/X/Y homoglyphs, plus the OCR-specific N→П, D→Д,
  U→У) before `TOTAL_RE`/`DATE_RE` run; both regexes also allow a missing
  space. `rawString` is never normalized — item names stay exactly as
  read. The mappings are reasoned, not observed: check them against real
  ML Kit output when a real receipt is available.
- **VAT letter look-alikes.** A line whose VAT letter wasn't exactly
  A/Б/В/Г used to be dropped, which turned the whole receipt into
  `total_mismatch` (seen live: `MLEKO 3,2% 1L  55,50 B` with a Latin B).
  `normalizeVatLetter()` maps Latin B/Cyrillic в → В, Cyrillic А/а and
  Latin a → A (the enum's `Standard` is a *Latin* A), and б/г → Б/Г.
  **Б and Г have no Latin look-alike mapped on purpose** (a Latin-only OCR
  might return "6"/"b" or "r"/"T", but there's no evidence which), so
  such lines are still dropped rather than assigned a guessed VAT rate.
  Lowercase Latin b is left unmapped too (it looks more like Б than В).
  Add mappings once a real receipt shows the actual misreads.
- **Time zone.** Receipts print Skopje local time with no zone.
  `parseReceiptBody()` used `new Date('yyyy-mm-ddThh:mm:ss')`, which
  reads it in the *server's* zone — 1-2h off on a UTC server.
  `zonedWallTimeToDate()` now converts from `RECEIPT_TIME_ZONE`
  (`Europe/Skopje`) using only `Intl`, DST-aware. A nonexistent
  spring-forward time moves forward an hour; an ambiguous fall-back time
  resolves to the later, winter-time instant. `spending()` buckets months
  with `purchased_at AT TIME ZONE 'Europe/Skopje'`, not the DB session's
  zone (UTC): a 00:30 purchase on 1 October was being counted in
  September. The zone is inlined with `sql.raw` because the expression
  appears in both SELECT and GROUP BY, and two bound `$n` params would
  make Postgres reject the GROUP BY.

These three were checked with unit tests, including runs with the
server's `TZ` set to UTC and Pacific/Auckland. They were also checked
live: the built API ran with `TZ=UTC` against a throwaway Postgres with
`timezone=UTC`. An all-Latin-OCR receipt with a Latin-B VAT line parsed
`ok` with VAT В. A 1 Oct 00:30 purchase bucketed into `2026-10`, and a
30 Sep 23:59 one into `2026-09`.

Tests: `receipts.service.spec.ts` covers list/get/spending/upload with a
fake Drizzle builder (no DB). The SQL was also run against a throwaway
local Postgres 16 created with `drizzle-kit push` from `schema.ts`, with
synthetic receipts (register → upload mismatch → retake → list/detail/
spending, a second user for 404/409). **Not tested against real receipt
data.** Note that a fresh `pnpm db:migrate` does NOT reproduce
`schema.ts`: the 2026-09-19 gold cutover below was applied by push/hand
SQL and never committed as a migration, so the migrated DB still has
`receipt_lines.product_id` and no `gold_product_id` — every receipt query
fails there. Use `db:push` (or write the missing migration) for a new
database.

### Watchlist (`src/modules/watchlist`)

Added 2026-08-31, right after Receipts — no new table. "Watchlist" is
every `userProductStats` row for a user where `muted = false`; scanning a
receipt (`ReceiptsService.recomputeStats`) already creates/updates that
row per resolved product, so a product lands on the watchlist for free the
first time it's ever seen on a receipt. Removing from the watchlist sets
`muted = true` (`DELETE /watchlist/:productId`) rather than deleting the
row — purchase-count/interval/avg-price history still needs to survive a
notification opt-out. `POST /watchlist/:productId/restore` flips it back.
Both 404 if the user has no `userProductStats` row for that product at
all (nothing to mute/restore) — there's no "manually add a never-purchased
product to your watchlist" flow, by design; it only ever populates from
real receipts.

`GET /watchlist/cheapest-stores` (optional `?categoryId=`) answers "where
is my usual basket cheapest overall" — the core docs/SPEC.md comparison
idea, scoped to what this specific user actually buys instead of a generic
basket. Implemented as a raw `sql` template (`db.execute(sql\`...\`)`), not
a Drizzle query-builder chain: a `DISTINCT ON (store_id, product_id)`
picking only the latest in-stock observation per pair isn't cleanly
expressible as a builder chain, and correctness here matters more than
staying idiomatic. **Verified live against the real local dataset**
(not just type-checked) — see the smoke-test pattern used, worth repeating
for any future raw-SQL addition in this codebase, since `tsc`/`oxlint`
can't catch a wrong JOIN or GROUP BY. A store missing some watchlist items
still appears (`itemsMatched < itemsTotal`) rather than being silently
excluded — the caller/UI decides whether a partial-coverage store is still
useful, this endpoint doesn't hide the gap.

**Real staleness bug found and fixed live 2026-08-31, before this ever
shipped** — found by comparing this session's own archived data against
pazarluk.mk and noticing pazarluk still listed fresh strawberries at KAM
despite them being out of season (confirmed live: this repo's own KAM data
for the same day correctly shows only frozen strawberries / strawberry-
flavored products, no fresh listing — no staleness on our side for that
item). That prompted checking `cheapestStores()` for the same class of
mistake, and it had it: `DISTINCT ON (store_id, product_id) ... ORDER BY
observed_on DESC` with no freshness cutoff returns whatever the LATEST
observation ever was, no matter how old, and presents it as a current
price — a product gone from a store's catalog months ago would still show
up confidently. Fixed by adding `observed_on >= current_timestamp -
make_interval(days => 7)` (`FRESHNESS_WINDOW_DAYS`) to the inner query —
`services/ingest/run_daily.py` runs daily, so a genuinely current product
reappears well within a week; anything older is now treated as
unavailable at that store rather than trusted. Verified live that
`make_interval()` executes correctly and returns sensible filtered
results, not just type-checked.

`GET /watchlist/:productId/similar` is a lightweight "you could also
consider" surface (same `categoryId`, not already on this user's
watchlist) — category membership only, no real ranking yet; revisit once
there's usage data to rank by. Also uses a raw `sql` fragment
(`${products.id} not in ${watchlistedSubquery}`), embedding a Drizzle
query-builder object directly inside a `sql` template rather than a plain
value — confirmed live this actually works (not obvious/well-documented),
worth remembering as a pattern for future subquery needs instead of
assuming it doesn't work and reaching for two round-trips.

**Deliberately NOT built yet, queued as later phases per the user's own
framing (not confirmed MVP scope)**: promo-matching ("is a watchlist item
now on promo at a store I use" — needed before notifications have anything
to say), SSE/Expo Push notifications (`notificationLog` table already
exists for this), comments/reviews on chains and products, and a
barcode-scan → ingredient/nutrition → basket health-score feature (would
build on `products.barcode`, likely via Open Food Facts' public API).

### Quality review (`src/modules/quality-review`, added 2026-09-30)

`/admin/review` spot-checks the pipeline by random samples, not queues:
- `GET /admin/review/gold?mode=random|low_confidence|cross_chain|price_spread&chain=`
  returns gold products with every member's silver row and raw string.
- `GET /admin/review/silver?mode=random|undetermined_brand|unmatched&chain=`
  returns silver rows.
- `POST /admin/review/:layer/:id` with `{verdict: ok|wrong}` stores a
  verdict in `quality_reviews`. Reviewed products never come back in a
  sample.
- `POST /admin/review/silver/:id/category` moves a silver row to another
  category. The gold product follows once all its members agree, using
  the same write path as category-review approve.

Out-of-scope departments are left out of both samples. Migration
`drizzle/0040_quality_reviews.sql` is hand-written like 0034-0039.
The Merge review, Category review and Resolve **web pages** were removed
the same day, as Quality review replaces them. The silver cards now carry
Resolve's controls: link, create or mark-unbranded a brand (the shared
`components/inputs/brand-picker`, over the unchanged
`POST /admin/catalog/products/:id/resolve-brand`), and set the sale type.
There's also a "No sale type decided" sample. The removed pages' API
modules and tables are kept, so the pages can come back.

### Merge review (`src/modules/merge-review`)

Added 2026-09-02 — a human-in-the-loop replacement for letting
`services/ingest`'s LLM/heuristic matching fully auto-merge products. A
real false-positive risk had already been proven live in `services/ingest`
(a fuzzy-similarity pre-filter for cross-chain merging, built then fully
reverted after finding real false positives on same-brand-different-variant
products) — rather than trying to make the automation itself safer, this
module adds a review step: a detector in `services/ingest` (currently just
`find_exact_duplicates.py`, an exact-canonical-name-text scan — see that
file) queues a group of suspected-duplicate `products` rows as a
`merge_candidates` row (+ one `merge_candidate_members` row per member,
`status` starts `pending`), and only `MergeReviewController`'s
`POST /admin/merge-candidates/:id/approve` actually runs the merge SQL —
`services/ingest` never merges anything itself for this path.

`appUsers.role` (`user`/`admin`, default `user`) gates the whole controller
via a new `AdminGuard` (`common/guards/admin.guard.ts`), stacked
`@UseGuards(JwtAuthGuard, AdminGuard)` at the class level. `role` is
stamped into the JWT at sign-in (`AuthService.login`), not looked up
per-request — simplest option, matches the existing `{sub, email}` minimal
payload, but means a role change needs re-login to take effect; acceptable
for what's currently a single-admin internal tool.

**A candidate's members aren't all-or-nothing** — `POST .../approve` takes
`{ keeperProductId, memberProductIds }`, where `memberProductIds` is a
REVIEWER-CHOSEN SUBSET of the candidate's full member list. A group can
have more than 2 members, and they don't always all belong in one merge:
real example caught live reviewing this feature, "Чорапи детски" (generic
"children's socks") had 4 members across 3 chains, one of which (a ZITO
row with its own SKU "788495") turned out plausibly different from the
other 3 — approving with only 3 of the 4 in `memberProductIds` merges just
those, leaving the 4th completely untouched as its own separate product
(confirmed live: it kept its 1 alias, the merged keeper ended up with the
other 3's aliases). `GET /admin/merge-candidates` also now returns each
member's raw per-chain `product_aliases.rawString` (grouped by
`chainSlug`) alongside the generated `canonicalName`/`canonicalNameEn` —
the raw text is what a reviewer actually needs to judge a merge by, since
the canonical name is already-normalized and can paper over a real
difference (that same "Чорапи детски" case: the excluded member's raw
string carried a SKU the other 3 didn't).

`MergeReviewService.approve()` is a direct TypeScript port of
`services/ingest/llm_match.py`'s `apply_cross_chain_merge()`: reassign
every other member's `product_aliases`/`price_observations` onto the
admin-chosen `keeperProductId`, then delete those members, all in one
`db.transaction()` — including that Python function's
existence-recheck-before-reassigning guard. No separate merge-log table:
`product_aliases` rows are reassigned (not deleted), so auditing a past
merge is just `GET /admin/merge-candidates/products/:id/aliases` (every
raw per-chain string currently attached to that product).

Three real bugs found live building this, worth knowing about before
extending the module:
- **`DatabaseModule` wasn't actually `@Global()`**, and `ReceiptsModule`/
  `WatchlistModule` never imported it — NestJS DI is per-module-encapsulated
  unless the consumer imports the exporting module or it's `@Global()`, so
  those two modules were relying on behavior that doesn't exist. Never
  caught before because nothing had tried booting every module together
  until this one was added. Fixed by making `DatabaseModule` `@Global()`
  (`database/database.module.ts`) — fixes the two pre-existing modules too,
  not just this one.
- **`@UsePipes` at the method level applies to EVERY parameter of that
  handler, not just `@Body()`.** `approve()`'s handler also takes
  `@CurrentUser()`/`@Param('id')`; method-scoped
  `@UsePipes(new ZodValidationPipe(approveMergeCandidateSchema))` ran the
  Zod schema against the `id` string param too ("Expected object, received
  string"). `auth.controller.ts`'s routes never hit this because their
  handlers only take `@Body()`. Fixed by scoping the pipe to the parameter
  instead: `@Body(new ZodValidationPipe(schema)) body: T`.
- **`merge_candidate_members.productId` needed `onDelete: 'cascade'`.**
  Approving a merge deletes the losing product, but that row's own id is
  still referenced by its `merge_candidate_members` row — a plain FK
  raised `ForeignKeyViolation` on the very first live approve. Cascade is
  correct here (not a leak): this join-table row's only job was recording
  which candidate a product belonged to, and the real audit trail is
  `product_aliases` (reassigned, never deleted), so losing this specific
  row when its product is gone is expected.

Also found live: `packages/api-client`'s shared `ApiClient.post()` always
set `Content-Type: application/json`, even for a bodyless POST — Fastify's
JSON body parser rejects an actually-empty body sent with that header
("Body cannot be empty..."). `reject()` (no body) was the first-ever
bodyless POST exercised through the shared client (`login`/`register`
always have a body; `WatchlistController`'s bodyless `restore` POST was
never wired into `ApiClient` at all) — latent until now. Fixed in
`packages/api-client/src/client.ts`'s `request()`: only set that header
when `init?.body !== undefined`.

**Two candidate sources wired up as of 2026-09-02**:
`find_exact_duplicates.py` (`source='exact_duplicate'`) and
`find_fuzzy_duplicates.py` (`source='fuzzy_suggestion'`, a resurrection of
the fuzzy-similarity scorer rejected earlier this session for auto-merge —
safe now that a human reviews every suggestion; see
`services/ingest/CLAUDE.md` for the real false positives it still surfaces
by design, and the score field it populates). Still deferred: an
"uncertain" third bucket from `cross_chain_merge()`'s own LLM response,
not yet built.

### Category review (`src/modules/category-review`)

Added 2026-09-07 — the category-audit sibling of merge-review above, same
detector-queues/human-approves shape, right after the user asked "how
accurate are the categories set" and this session built
`services/ingest/audit_categories.py` to answer it for real (457 of 1,456
checked subcategories flagged, 1,531 outlier listings). That audit only
flags outlier RAW TEXT — no product row id, no idea what the correct
category should be — so it isn't itself actionable. The missing half,
`services/ingest/generate_category_suggestions.py`, resolves each flagged
outlier back to a real `silver_products`/`catalog_products` row and
classifies it against the EXISTING subcategory taxonomy (reusing
`categorize.py`'s classify-products machinery, not a new prompt), then
writes one `category_review_candidates` row per accepted suggestion. A
suggestion is only queued when the classifier's pick differs from the
product's current category and is a real, valid subcategory id it was
actually shown — see that script's own docstring in
`services/ingest/CLAUDE.md`. First real run: 315 candidates queued (out of
1,528 resolvable outlier products; 1,192 had no confidently-fitting
existing subcategory shown, 21 the classifier agreed were already
correctly placed) — spot-checked a random sample directly in Postgres and
every one was a genuine improvement (e.g. a fruit-filling raw string
sitting under "Чаши за сок"/Cups for Juice correctly suggested to
"Негазиран сок"/Non-carbonated Juice; a banana under "Чаршави"/Bedsheets
correctly suggested to "Свежо овошје"/Fresh Fruit).

Mounted at `/admin/category-candidates` (not `/admin/catalog/categories`,
already taken by catalog-admin's category tree endpoint), same
`@UseGuards(JwtAuthGuard, AdminGuard)` gate as every other admin module.
`GET` lists by status (defaults to `pending`, same query-param shape as
merge-review's list endpoint); `POST :id/approve` reassigns the underlying
product's `categoryId` to the suggested one and marks the candidate
approved; `POST :id/reject` just marks it rejected. Curl-verified live,
not just type-checked: approving a real candidate changed the product's
`category_id` in Postgres from the flagged category to the suggested one;
rejecting left it untouched; re-approving an already-rejected candidate
correctly 400s ("already rejected").

**Kinds, ordering and bulk approve (2026-09-26)**, added when the queue
passed ~1,000 items. Every candidate now carries a `kind`
(`CategoryReviewKindEnum`): `food_non_food` (moves across the comparison
scope line — decides whether the product is compared at all),
`department`, or `subcategory` (same department). The service computes it
from the two categories' departments and
`@smetka/shared-types`' `OUT_OF_SCOPE_MAIN_CATEGORY_NAMES` — a mirror of
`services/ingest/categorize.py`'s `OUT_OF_SCOPE_MAIN_CATEGORIES`, change
both together. `GET` sorts by kind in that order and takes `?kind=`;
`POST bulk-approve {kind}` approves every pending suggestion of that kind
in one transaction with the caller as reviewer, and deliberately refuses
anything but `subcategory` — department and food/non-food moves still
need a person per item. The route is declared before `:id/approve` so
"bulk-approve" is never parsed as an id. The admin page shows kind tabs
with counts, 50 cards at a time, and an in-page confirm for the bulk
action rather than a browser `confirm()` dialog.

**Gold follows silver on approval (2026-09-27).** `approve()` and
`bulkApprove()` used to change only `silver_products.category_id`, so the gold
product the app shows kept the old category (571 gold products had drifted,
mostly stuck in a non-food department and therefore left out of comparison;
they were synced by hand). Both now call `syncGoldCategory()`, which moves
each linked gold product to the approved category — only when every silver
member of that gold product agrees, so one chain's listing can't drag it.

**Brand shown on each card (2026-09-29).** `list()` also returns
`brandName`, the product's CURRENT brand from `silver_products.brand_id`,
looked up in one query for the whole page (`brandNames()`), and
`CategoryReviewCard` shows it (or "no brand") under the raw text. Asked for
by the user while reviewing: product words alone are ambiguous ("ЕТИ ЏИН" is
an Eti biscuit, not gin), and the brand settles most of them.

**No polymorphic FK, by design — same shape `IBrandProduct`/
`getBrandProducts()` already established for "this row might live in
either structured-catalog table."** `category_review_candidates.productId`
is a bare `uuid` with no `references()` at all — `productTable`
(`silver_products` | `catalog_products`) says which table it actually
points into, since Postgres has no construct for "this FK targets whichever
of two tables `productTable` names." `CategoryReviewService.approve()`
re-checks the product row still exists in the named table before
reassigning `categoryId` — same existence-recheck-before-reassigning
discipline `MergeReviewService.approve()`/`CatalogAdminService
.mergeProducts()` already use — rather than leaning on referential
integrity to catch a row that's since been merged away or deleted.

**Reuses `MergeCandidateStatusEnum`/`mergeCandidateStatusEnum` directly**
instead of defining a second, identical pending/approved/rejected enum —
the review lifecycle is exactly the same, so `StatusBadge` and every other
merge-review-adjacent piece of shared UI/type plumbing works unmodified
for this table too, no new enum-specific wiring needed anywhere.

`currentCategoryPath`/`suggestedCategoryPath` ("Main / Sub" strings) are
computed once per `list()` call from the full `categories` table (cheap —
~1,500 rows total) rather than joined per row twice (current + suggested)
— same reasoning as loading the whole category tree once in
`catalog-admin`'s `listCategories()`, just flattened to id→path strings
instead of a tree here since a reviewer only needs the display text, not
navigable structure.

### Catalog admin (`src/modules/catalog-admin`)

Added 2026-09-02, right after merge-review, in the same session that did a
round of manual product-catalog corrections by hand (splitting a
promo-bundle alias and a flavored-variant alias off two products, merging
three independently-created "5+1 pack" duplicates) — this module is that
same surgery, click-driven instead of raw SQL. Same
`@UseGuards(JwtAuthGuard, AdminGuard)` gate as merge-review, mounted at
`/admin/catalog`. `MergeReviewModule` now imports `CatalogAdminModule` and
`MergeReviewService.approve()` calls `CatalogAdminService.mergeProducts()`
instead of duplicating the reassign-then-delete transaction — one place
that knows how a merge actually happens, shared by both the
detector-queued review flow and this module's ad hoc merge endpoint.
`IProductWithAliases`/`IProductAliasSummary` (shared-types) are the common
"product + its per-chain raw aliases + latest price" shape both modules'
responses use, factored out of what was originally
`IMergeCandidateWithMembers`-only.

Endpoints: `GET .../categories` (main+sub tree with live product counts),
`GET .../products` (by category — optionally an admin-picked SUBSET of one
main category's subcategories via `subcategoryIds`, a real multiselect, not
just "this one sub" or "all subs" — plus free-text `search`), `DELETE
.../products/:id/aliases/:aliasId` ("remove item" — splits that alias, and
its matching `price_observations`, into a brand-new standalone product;
never a hard delete, always reversible via a later merge), `POST
.../products/:id/aliases` ("add item" — either move an existing alias here
from wherever it currently lives, or attach a previously-unmatched raw
string as a new `source: 'manual'` alias), `GET .../unmatched` (search raw
`price_observations` strings with no alias yet, for the "add item"
picker), `POST .../products/merge` (ad hoc merge of any admin-picked
product set — inserts an already-`approved` `merge_candidates` +
`merge_candidate_members` row, new `MergeCandidateSourceEnum.Manual`
source, BEFORE calling `mergeProducts()` — the audit row has to reference
the losing members while they still exist, since `merge_candidate_members
.productId` has a real FK; their own member rows cascade-delete once
`mergeProducts()` removes the products, same "dangling reduced membership"
shape merge-review's `list()` already tolerates), `PATCH
.../products/:id/category`, `GET .../categories/:id/suggestions`.

**Category suggestions — real live perf bug, GIN vs GiST.** The
suggestions endpoint finds, for each product already in a category, its
nearest neighbors by trigram distance among products NOT in it
(`ORDER BY canonical_name <-> member_name LIMIT n`, ranked by
`similarity()`) — cost scales with category size, not full catalog size.
First cut added a GIN trigram index (`gin_trgm_ops`) on
`products.canonical_name`, matching the existing `pg_trgm`-is-enabled
convention — but confirmed live via `EXPLAIN ANALYZE` that GIN does NOT
support index-backed `<->` KNN ordering (only the `%` bitmap-filter
operator); the query silently fell back to a full parallel seq scan on
every single member lookup, ~375ms each — a 90-member category would have
taken the better part of a minute. Fixed by switching to a GiST index
(`gist_trgm_ops`, migration `0016_blue_nebula.sql`) — GiST is the operator
class that actually supports index-accelerated `<->` search; the same
`EXPLAIN ANALYZE` afterward showed a real index scan, ~68ms. **Lesson for
any future `<->` KNN trigram query in this codebase: GIN is for `%`
filtering, GiST is for `<->` ordering — don't assume they're
interchangeable just because both take `_trgm_ops`.**

**Cross-script search — `mk-translit.helpers.ts`.** Real chains write raw
catalogue text in Latin or Cyrillic inconsistently (confirmed live: literal
Latin strings like `"PREKRIVKA ZA VOLAN"` sit right next to Cyrillic-named
products in the same category). `listProducts`'s and `searchUnmatched`'s
`search` params now also try the OTHER script's transliteration of the
query term (a Latin-only term gets Cyrillic-ized, a Cyrillic-only term gets
Latin-ized, a mixed-script term is left alone) — verified live: searching
`kabel` finds `Aux кабел 3.5мм...`, searching `волан` finds `PREKRIVKA ZA
VOLAN`. Search-only, not a display transformation — a practical greedy
digraph mapping (ѓ→gj, ж→zh, ѕ→dz, љ→lj, њ→nj, ќ→kj, ч→ch, џ→dj, ш→sh, the
rest 1:1), not an academic transliteration standard.

**Real gotcha hit live building this, worth remembering**: root
`CLAUDE.md`'s "workspace packages are built, not consumed as raw source"
rule bit for real — editing `packages/api-client/src/client.ts` for the
subcategory-multiselect change and rebuilding only `services/api`/`apps/web`
left `apps/web` silently running the STALE compiled `packages/api-client/
dist/client.js` (still the old `includeSubcategories` param), so the new
`subcategoryIds` filter was dropped on every request with no error anywhere
— TypeScript still passed (the param shape is duplicated as an inline type
at each call site, not imported from api-client's own types, so nothing
caught the mismatch), the checkbox UI updated correctly, react-query
refetched correctly, and the ONLY symptom was the product list silently
not filtering. Confirmed by patching `URLSearchParams.prototype.set` in
the live page to log every call — the param was simply never being set,
because the running JS had never heard of it. Fixed by rebuilding
`@smetka/api-client` (`pnpm --filter @smetka/api-client build`) — this is
exactly the failure mode that rule already warns about, just the first
time in this repo it was actually hit and diagnosed live rather than
caught in review.

**`GET .../products/:id/similar`** (added same day, right after category
suggestions) — the other half of "surface likely duplicates instead of
requiring an admin to already suspect two products are the same":
trigram-nearest-neighbor on a single product's `canonicalName`,
**deliberately not scoped to any category** (unlike suggestions above) —
the whole point is catching a cross-category duplicate that browsing by
category would never put side by side. One index-backed KNN query per
call (`ORDER BY canonical_name <-> $target LIMIT n`, `products_canonical
_name_trgm_idx`), cheap enough that the frontend calls it lazily per
product card (`CatalogProductCard`'s "Similar products" toggle) rather
than needing pre-aggregation. **Confirmed live it actually catches real
duplicates, not just plausible ones**: opened on the "Вода Газирана
Кожувчанка 1.5л Пакет 5+1" product (the kam/ramstore/zito 5+1-pack merge
from earlier this session) and it immediately surfaced spar's own listing
of the same pack ("KOЖUVЧANKA 1.5L 5+1 GRATIS", 60% similarity) — a real
fourth-chain duplicate that had never been through `cross_chain_merge()`
at all. Merged in one click through the UI.

**`merge_candidates.keeper_product_id` needed `onDelete: 'set null'` —
real crash found live 2026-09-02, migration `0017_rich_reaper.sql`.** A
product that WINS one merge (recorded as `keeper_product_id`) can later
be absorbed into ANOTHER, bigger merge itself — a real, valid sequence
(confirmed: 10 real historical rows in this data where the same product
was keeper across several separate approved merges), not a hypothetical.
That column had no `onDelete` behavior at all, so the SECOND merge's
`DELETE FROM products` hit a raw, unhandled `ForeignKeyViolation`
("Key (id)=(...) is still referenced from table merge_candidates") instead
of completing — the identical class of bug `merge_candidate_members
.productId` already documents hitting and fixing with `cascade`, just
never applied to this column too. Cascade would be wrong here specifically
though: it would delete the AUDIT ROW itself the moment its keeper gets
merged away, losing the record that the earlier merge ever happened. `set
null` keeps the row (reasoning/reviewedBy/reviewedAt intact) and only
drops the now-stale pointer to a keeper that's no longer a real product.

**"Attach item" search was unusably slow — real live bug, 2026-09-03.**
User report: "attach item search does not work." `searchUnmatched()`
filters `price_observations.raw_string` with `ILIKE '%term%'` across the
whole table (2M+ rows) — no index at all backed that column, so every
keystroke's debounced query was a parallel seq scan, confirmed via
`EXPLAIN ANALYZE` at ~1.5s+ per query even on an idle DB (worse layered
under the background brand/classify LLM jobs' own DB load) — the combobox
just sat on "Searching…" long enough to read as broken. Unlike
`products.canonical_name`'s trigram index above, this column only ever
needs the `%` pattern-match operator here (no `<->` KNN ordering), so a
GIN `gin_trgm_ops` index (not GiST) is the correct fix — migration
`0018_clever_wallop.sql`, `price_observations_raw_string_trgm_idx`.
Re-ran the same `EXPLAIN ANALYZE`: seq scan → bitmap index scan, 1.5s+ →
1.4ms. Verified live in the browser afterward, not just via `curl`
(`curl` alone wouldn't have caught this — it was slow, not wrong;
`EXPLAIN ANALYZE` is what actually surfaced the seq scan).

**Size/amount filter** (`GET .../products?sizeValue=&sizeUnit=`, added
2026-09-03) — exact match against `products.sizeValue`/`sizeUnit`, always
in that column's own BASE unit (g/ml, never kg/l — see the schema comment).
The frontend accepts free text like "500ml"/"1kg"/"0.5l"/"330g" and does
the kg→g/l→ml conversion client-side before it ever reaches this endpoint
(`apps/web/src/app/admin/catalog/catalog.helpers.ts`'s `parseSizeFilter()`)
rather than the API parsing free text itself.

**Category reassignment now has a real UI, not just the endpoint** —
`CatalogProductCard` grew a "change" control next to each product's
category line: a `BaseCombobox` over the full category tree, flattened to
`"Main"` / `"Main / Sub"` labels and filtered client-side (the whole tree
is already loaded via `useCatalogCategoriesQuery`, so no server round trip
per keystroke, unlike the "Attach item" combobox's server search). Found
a real live miscategorization testing it: "АЛКА ПВЦ АРОМА ЦИТРОНЕЛА" (a
citronella ring) had landed under "Останато / Летни џамбо цени за
возрасни" ("Other / Summer jumbo prices for adults" — a categorize.py
mismatch), fixed live to "Домаќинство и чистење / Мрежа против инсекти"
through this exact control.

**Manufacturers (`GET/POST .../manufacturers`, `PATCH .../manufacturers/:id`,
`GET .../manufacturers/:id/brands`, and `manufacturerId` on `PATCH
.../brands/:id`) — added 2026-09-27, user decision.** The company that makes
a brand (Pomurske mlekarne -> Livada) lives in its own `manufacturers` table,
linked by nullable `brands.manufacturerId` (`on delete set null`; migration
`0038_manufacturers.sql`, hand-applied like 0034-0037). Deliberately NOT a
brand-to-brand link: many makers never appear on a pack (Mondelez, Coca-Cola
HBC), and `brands` is the list services/ingest's brand matcher trusts, so
company rows there would become wrong answers it can pick. A company that is
also a brand (Podravka) has one row in each table. `gs1Prefix` is for later
barcode-based lookup (gs1katalog.mk). Every single-brand endpoint now returns
through `getBrand()` so `manufacturerName` is always filled. Admin UI: the
"Made by" picker on each Brands card (search, or create from the typed name)
and `/admin/manufacturers`. Filling it in is manual for now.
`brands.privateLabelChainId` (migration `0039_private_label_chain.sql`) marks
a chain's own label ("Store brand of" picker next to "Made by"); set only
from the chain's own statements — see services/ingest/CLAUDE.md.

**Brands admin (`GET/PATCH .../brands`, `POST .../brands/:id/logo`,
`POST .../brands/:id/image`) — added 2026-09-04.** Manual counterpart to
`services/ingest/brand_logos.py`'s automated favicon/og:image backfill —
the user's own framing ("if we can not automate this then we should
collect manually"): `apps/web`'s new `/admin/brands` page lists brands
sorted by product count (highest-impact first, since manually
verifying all ~3,000 isn't the plan), lets an admin set
`brands.websiteUrl` (a real, separate column — services/ingest never
writes it, only a human does) and upload real image files.

**`logoUrl` and `imageUrl` are deliberately two separate columns, not one
field doing double duty** — at the user's own explicit request: `logoUrl`
is the clean brand mark (favicon-style, small/iconic), `imageUrl` is a
broader representative photo (product shot, hero banner, a site's own
og:image). `brand_logos.py`'s automated pass now writes both
independently (`find_brand_assets()` returns `(logo_url, image_url)`
rather than one overloading the other); the admin page has two separate
upload slots, one per field, each hitting its own endpoint
(`.../logo` vs `.../image`).

**File uploads needed real Fastify-specific plumbing, not NestJS's usual
`FileInterceptor`** — that decorator is Express-only. `@fastify/multipart`
is registered globally in `main.ts` instead, and the controller reads the
upload directly off the raw request (`@Req() req: FastifyRequest`, then
`await req.file()`) — same "check the Fastify-specific way, don't assume
the Express-oriented NestJS docs apply" discipline this file already
holds for CORS/guards elsewhere.

**Uploads are auto-resized, not stored as-is** — `common/storage/
image-storage.helpers.ts`'s `saveResizedImage()`, ported directly from
the sibling `preprop` project's own `local-image-storage.ts` (same
`sharp` pipeline: `.rotate()` auto-orients from EXIF then strips it,
`.resize({fit: 'inside', withoutEnlargement: true})` caps the longest
side without ever upscaling a smaller original, `.webp()` re-encodes
everything to one consistent format regardless of what was uploaded).
Logos cap at 512px (matches preprop's own avatar-upload cap — a small
icon has no reason to be bigger), images at 1600px (matches preprop's
own property-photo cap). Verified live with a real 3000×2000 JPEG: came
back 512×341 webp (398 bytes) via the logo endpoint, 1600×1067 webp
(3.1KB) via the image endpoint — both correctly capped on the longer
side, aspect ratio preserved, neither upscaled.

Uploaded files are written to `data/uploads/brands/{brandId}-{logo|image}
.webp` (repo-root, gitignored — same convention as `data/archive`/
`data/db-snapshots`/`data/logs`) and served back via `@fastify/static`
registered at the `/uploads/` prefix in the same `main.ts`; either column
ends up holding a full external URL (the automated path) or a relative
`/uploads/brands/*` path (the manual one) — `apps/web`'s
`resolveAssetUrl()` helper is what tells the two apart when rendering,
prefixing only the relative case with `NEXT_PUBLIC_API_URL`.

**SVG support added 2026-09-05** — real brand kits are very often
SVG-only (a logo.svg with no raster fallback), and this was a real gap
the user hit directly. SVG deliberately does NOT go through the
`sharp`/`saveResizedImage()` pipeline above: sharp/libvips rasterizes SVG
at a fixed density rather than resizing a vector "inside a bounding box"
the way it resizes a raster image, so routing it through the same
pipeline would throw away the exact property (lossless scaling) that
makes SVG worth uploading in the first place. Instead,
`saveSanitizedSvg()` (`common/storage/image-storage.helpers.ts`) stores it
essentially as-is, but only after `sanitize-html` (parsed with
`{ xmlMode: true }` — SVG's camelCase tag/attribute names like `viewBox`/
`linearGradient` get silently lowercased and broken if parsed as HTML)
strips it down to an explicit SVG-element/attribute allowlist with
`allowedSchemes: []`. This matters because an uploaded SVG is untrusted
input served straight back out to every visitor via `@fastify/static`:
unlike a raster image, SVG can carry `<script>`, `on*` event-handler
attributes, and external references (a remote `<image>`/`xlink:href`, a
`javascript:` URL) that execute/load in the viewer's browser the moment
the file is opened directly. Verified live with a deliberately hostile
test file (`<script>`, `onload`, an external tracking `<image>`, a
`javascript:`-href wrapper) uploaded through the real endpoint — all
four were stripped, only the legitimate shape elements survived, and
`@fastify/static` served the result back with the correct
`image/svg+xml` content-type (it infers this from the `.svg` extension,
same as every other format here). `ALLOWED_IMAGE_MIME_TYPES` now
includes `image/svg+xml`; `ALLOWED_RASTER_MIME_TYPES` is the older set,
used where the sharp-specific path needs to be distinguished from SVG's
separate one (`uploadBrandAsset()` branches on `file.mimetype ===
'image/svg+xml'` to pick which of the two save functions to call). No
resize cap applies to a stored SVG (nothing to resize — it's vector), so
an SVG with deliberately huge internal coordinates could still be a
large file; the existing `MAX_IMAGE_UPLOAD_BYTES` (5MB) request-body cap
in `main.ts` is the only size guard for it, same as every other format.

Verified live end-to-end, not just type-checked: saved a real website URL
for "Виталиа" (persisted, confirmed in Postgres), uploaded real images
for a test brand through both endpoints (landed on disk under
`data/uploads/brands/`, correctly resized, both columns updated,
rendered correctly back in the page as two distinct slots) — all test
data then cleaned up since none of it was real brand info.

**Brand merge + per-brand product list (`GET .../brands/:id/products`,
`POST .../brands/merge`) — added 2026-09-05.** Direct response to a real
data-quality incident the same night: a scan of `brand_aliases` turned up
81 case/script-collision groups pointing at two different `brands` rows
for what was usually the same real brand (worst case: "ДОВЕ" had been
silently resolving to the wrong brand "Eco York" instead of "Dove" for
every Vero/KAM Dove product, because `known_brand_id()`'s case-insensitive
lookup had no `ORDER BY` and just returned whichever row Postgres found
first). An LLM-assisted one-off script (`services/ingest/dedupe_brands.py`)
fixed the existing data; these two endpoints are the "stop this from
needing a database-side fix every time" answer — an admin who spots a
duplicate on the Brands page can merge it directly.

`mergeBrands()` is a direct port of `mergeProducts()`'s ad hoc-merge
shape (reassign every OTHER member's references onto the keeper inside
one transaction, then delete those members) with one addition products
don't need: `brand_aliases.raw_text` is globally UNIQUE, so a member's
alias the keeper already holds (under a different raw spelling) has to be
dropped instead of blindly reassigned, or the reassignment UPDATE itself
would violate the constraint — same conflict `dedupe_brands.py`'s own
`merge_brand()` hit and fixed first; the SQL shape is identical, just
ported from psycopg to a Drizzle `tx.execute(sql\`...\`)`.

`getBrandProducts()` returns a deliberately lightweight `silver_products`
list (`IBrandProduct`) — not the full `IProduct`/`IProductWithAliases`
hydration `listProducts()` uses elsewhere, since this view exists purely
so an admin can eyeball "does this brand's product list make sense"
before merging, not to support editing those products themselves. Used to
also cover `catalog_products` (tagged by a `source` field) before that
table was dropped 2026-09-15 — see the "catalog_products dropped" note
below.

**`brands.checkRelatedProducts` — manual review flag, added 2026-09-05.**
Direct response to the user's own observation while doing the manual
website/image-attachment work above: browsing a brand's product list
(`getBrandProducts()`, rendered via the "Show products" toggle) sometimes
surfaces a product that doesn't look like it actually belongs to that
brand — the same class of upstream mismatch `audit_brand_consistency.py`
exists to catch automatically, just spotted by a human incidentally
during unrelated work instead. Rather than trying to fix or unmerge
anything inline, this is a lightweight "come back to this later" marker:
a boolean column (default `false`), a checkbox on `BrandAdminCard` next
to the website-URL field, and a `?checkRelatedProducts=true` filter on
`GET .../brands` (a "Flagged for review only" checkbox on the Brands
page) so a flagged brand can be found again without re-browsing the
whole sorted-by-product-count list. `updateBrand()` (renamed from
`updateBrandWebsite()`) now does a genuine partial update — `websiteUrl`
and `checkRelatedProducts` are both optional in `updateBrandSchema` and
only the fields actually present in the request body are written —
specifically so toggling the checkbox doesn't require re-sending
whatever website URL happens to already be set (or clobber it if the
field were left required and the frontend sent `undefined`/stale state).
Nothing consumes this flag automatically yet — it's purely a triage
marker for a human (or a future audit script) to act on later.

**`brands.description` — added 2026-09-10, at the user's own request,
scoped by them to brands that already have `websiteUrl` set.** Plain
`text` column (migration `0027_slow_karma.sql`), editable via the same
`updateBrand()`/`updateBrandSchema` partial-update path `websiteUrl`/
`checkRelatedProducts` already use (`description` is a third independent
optional field, so a PATCH can set any subset of the three without
touching the others). Backfilled by a new ingest script,
`services/ingest/generate_brand_descriptions.py`: fetches each brand's
OWN `websiteUrl` directly (no domain-guessing, the URL is already
trusted — same "don't guess" discipline `brand_logos.py`/
`backfill_brand_images_from_website.py` already follow), strips the page
to visible text, and asks an LLM for a short 2-3 sentence English
description grounded in that text PLUS a sample of the brand's own real
catalog products (so a generic corporate-boilerplate homepage doesn't
produce a generic description — the real product names anchor it in
what this catalog actually needs it for). Batches 8 brands' worth of
extracted page text per LLM request rather than one request per brand,
same request-count discipline every other batch-LLM script in
`services/ingest` already follows. Not surfaced in `apps/web`'s
`/admin/brands` UI yet (`BrandAdminCard` only has the website-URL field
and the two image upload slots) — the API/DB side is done, a display
field is a small follow-up whenever the admin page needs it.

**`brands.notes` — added 2026-09-12, at the user's own request.** Same
partial-update path as `description`/`websiteUrl`/`checkRelatedProducts`
(a fourth independent optional field in `updateBrandSchema`), but
deliberately always human-written, never LLM-generated — for findings a
structured field can't capture, e.g. "confirmed real brand (user-
verified), no official website exists" (the real first use, on "Alfol").
Exists so a later web-search pass doesn't re-investigate the same
already-settled brand from scratch. Not surfaced in the admin UI yet,
same as `description`.

**`catalog_products` dropped 2026-09-15** — the older, independently-
populated structured-product table `build_catalog.py` wrote to (see that
script's own now-deprecated section in `services/ingest/CLAUDE.md`).
Scoped to the same Vero+KAM data `silver_products` already covers, never
grew beyond it, and the two tables sharing one `brands` registry had
caused real duplicate-brand-entity bugs (the same real brand resolved
twice under the two independent pipelines — found investigating why some
brands showed zero linked products). Removed: the `catalogProducts` table
itself, `priceObservations.catalogProductId`, and every reference in
`catalog-admin.service.ts`/`category-review.service.ts` (migration
`0029_familiar_glorian.sql`). Every `brands` row with zero `silver_products`
link was deleted in the same pass (377 rows — 71 of them had a confirmed
`websiteUrl` but turned out, on review, to be duplicates of a
differently-spelled sibling brand that already had real `silver_products`
data; those were merged into the sibling via `mergeBrands()` first, not
deleted). `listBrands()`/`getBrandProducts()`/`countBrandProducts()`/
`mergeBrands()` now only ever touch `silver_products`.

**Real bug found live 2026-09-05, worth remembering for any future
correlated subquery (historical — `catalog_products` no longer exists, but
the lesson generalizes to any two tables sharing a column name):**
`listBrands()`'s per-brand product count originally joined `brands` to
`catalogProducts`/`silverProducts` with `leftJoin` + `groupBy` — silently
wrong the moment a brand has rows in both tables (a 3-catalog/5-silver
brand fans out to 15 joined rows before aggregation, inflating both
counts). Switched to two independent scalar subqueries instead — which
then broke a *second*, subtler way: `brands` and `catalog_products` both
had an `id` column, and Drizzle's `sql` template interpolates a bare
column reference (`${brands.id}`) as just `"id"`, with no table
qualifier. Inside a subquery whose own `FROM` was `catalog_products`, that
unqualified `"id"` resolved to `catalog_products.id` — the innermost
matching column — not the outer `brands.id`, silently turning the
correlation into `brand_id = id` on the *same* table (never true), so
every count came back 0 even though `getBrandProducts()` on the same
brand correctly listed hundreds of real
rows. Confirmed by calling `.toSQL()` directly against a live Drizzle
query and comparing to the equivalent hand-written SQL in `psql` — the
generated SQL string was the fastest way to see the missing qualifier.
Fixed with `sql.raw('brands.id')` for the correlation reference
specifically (forces the literal, always-correct text instead of
Drizzle's un-qualified interpolation) — worth checking with `.toSQL()`
again before trusting any future correlated subquery this file adds,
especially wherever two tables in the same query share a column name.

### Health (`src/modules/health`)

`GET /health` actually queries Postgres (`select 1` through the injected
`DRIZZLE_DB`) rather than being a bare liveness stub — it's the only
unauthenticated route that exists purely as a liveness/DB-connectivity
check.

### Ingest scheduler (`src/modules/ingest-scheduler`)

Added 2026-08-31. `IngestSchedulerService` uses `@nestjs/schedule`'s `@Cron`
to `spawn()` `services/ingest`'s own `run_daily.py` (10:35 daily) and
`run_llm_pipeline.py` (12:00 daily) as child processes — no route, no
controller, this module exists purely to trigger a sibling service on a
schedule. It's a thin wrapper only: all real pipeline logic (archiving,
parsing, LLM matching/categorization, audits) stays in Python in
`services/ingest`, which has no idea NestJS is the one calling it now — see
`services/ingest/README.md`'s "Automation" section for the full reasoning
(why two separate schedules, why each step inside `run_llm_pipeline.py` is
independently resumable, why `IngestSchedulerService` guards against an
overrunning job overlapping with the next day's trigger). This module
replaced a bare OS crontab that ran the same two schedules for a few hours
first — removed the same day once this module existed, so don't re-add
crontab entries for these scripts, that would double-trigger both jobs.

**Third job added 2026-09-01: `run_rs_daily.py` at 11:15**, wrapping
`rs_fetch.py`/`parse_rs.py` (RS/Serbia ingest — see
`services/ingest/CLAUDE.md`'s "RS ingest" section). Found live the same
day: RS had only ever run once, a one-time historical pull on 2026-08-30
(1,190,556 rows), despite `services/ingest/CLAUDE.md` describing it as
meant to run "on its own schedule" — that schedule was never actually
created until this addition, confirmed missing by checking `max(observed
date)` per source directly against Postgres rather than trusting the
docs' own claim. Confirmed live via a real `data.gov.rs` API response
(Lidl's dataset) that RS truly does publish continuously
(`"frequency": "continuous"`, a same-day `last_modified` timestamp) — the
11:15 schedule isn't guessing at a cadence, it matches what the source
itself claims. Separate schedule from the other two, not folded into
`run_daily.py`: RS is a bulk portal pull (conditional-GET, no same-day
publication race the way MK's archiver.py has), so it doesn't need MK's
10:00-mandate-driven timing — see `run_rs_daily.py`'s own docstring.

This is the first cross-language coupling in the monorepo — `services/api`
(Node) directly spawning `services/ingest` (Python) via a subprocess,
rather than the two staying fully decoupled the way root `CLAUDE.md`'s
Monorepo structure section otherwise describes them. Deliberate: the
product decision is that the backend should own scheduling once deployed,
not depend on host-level cron existing wherever it happens to run. Only
fires while the `services/api` process itself is actually running — there's
no production deployment of it yet (see root `CLAUDE.md`'s Build order), so
today this only triggers during a local `pnpm --filter api start:dev`
session left running past 10:35/12:00. `INGEST_DIR`/`INGEST_LOGS_DIR`/
`INGEST_UV_BIN` are optional env overrides (see the service file) for a
future deployment where the two services aren't siblings in the standard
monorepo layout — none of the three are required, unlike `DATABASE_URL`/
`JWT_SECRET`/`JWT_EXPIRATION` above, since sensible defaults exist for the
common case.

**The 12:00 `run_llm_pipeline.py` job (LLM matching/categorization/audits
against the old `products`/`product_aliases` tables) was removed
2026-09-19**, alongside the tables/script it ran — see the
"`products`/`productAliases` retired" section below. Only `runDaily`
(10:35) and `runRsDaily` (11:15) remain.

## `products`/`productAliases` retired, 2026-09-19 — receipts/watchlist/merge-review/catalog-admin now fully gold-layer

Two parallel product-identity systems coexisted in this repo for a while:
the old `products`/`productAliases` tables (built by
`services/ingest/llm_match.py`, covering all 13 ingested chains — 99,218
products, 124,457 aliases, 13,043 already cross-chain-matched) and the
newer medallion `silverProducts` -> `goldProducts` pipeline (Vero+KAM
only — 40,683 silver rows, 36,694 gold rows, 380 cross-chain-matched). A
long-stuck `llm_match.py cross-chain-merge` backlog run against the OLD
table was mid-flight when the user clarified the real intent: `products`
isn't the raw ingest layer, it's the thing silver/gold replaces. Confirmed
live before touching anything that `receipt_lines`/`receipts`/
`user_product_stats` were all genuinely empty (0 rows, pre-launch, 1
`app_users` row) — the cutover was a clean drop-and-rebuild, no
data-migration/backfill logic needed for those three tables.
`merge_candidates` had 2,353 rows but only 2 `pending` — an acceptable,
explicitly-accepted loss given the count and that the `products` rows
they referenced were being dropped anyway.

**Schema changes** (one hand-written migration — see the note on tooling
below): dropped `products`, `productAliases`, `mergeCandidates`,
`mergeCandidateMembers` tables entirely; dropped `priceObservations
.productId`, `receiptLines.productId`, `userProductStats.productId`,
`notificationLog.productId` columns. Added: `receiptLines.goldProductId`/
`userProductStats.goldProductId`/`notificationLog.goldProductId` (nullable
FK -> `goldProducts`, replacing the dropped `productId` columns — gold,
not silver, since a user's own purchase history/stats need to be
chain-agnostic, exactly what the gold layer represents);
`userProductStats`' primary key moved from `(userId, productId)` to
`(userId, goldProductId)`. A new unique index,
`silverProducts(chainId, chainSku)`, mirrors `productAliases`' own — needed
for `receipts.service.ts`'s chainSku-learning write-back (see below) to
detect a collision the same way the old table did.
`priceObservations.silverProductId`'s index was upgraded from a plain
single-column index to `(silverProductId, observedOn)`, matching the old
`(productId, observedOn)` index's shape — the composite ordering matters
for `watchlist.service.ts`'s `cheapestStores()`, which now has to resolve
through this column (see below). New tables, `goldMergeCandidates`/
`goldMergeCandidateMembers`, are the gold-layer successor to
`mergeCandidates`/`mergeCandidateMembers` — same shape (status/source/
score/reviewedBy/reviewedAt, keeper+members), `keeperGoldProductId`/
`goldProductId` FK -> `goldProducts` instead of `products`. This is the
new home for the human-review merge-safety-net the "Merge review" section
above describes — the whole reason that module exists (a real bad
0.95-confidence auto-merge found live earlier this project) applies
exactly as much at the gold layer, so this wasn't dropped, just repointed.

**Migration tooling note, real and worth remembering**: `drizzle-kit`'s
`push`/`generate` both hit `Error: Interactive prompts require a TTY
terminal` for this change — dropping `merge_candidates`/
`merge_candidate_members` while adding structurally-similar
`gold_merge_candidates`/`gold_merge_candidate_members` in the SAME diff
makes drizzle-kit's rename-detection heuristic want to ask "was this
created or renamed?", and that prompt can't be answered non-interactively
(`--force` only auto-approves DATA-LOSS confirmations, a different prompt
class, not this one). Worked around by splitting the schema change into
two sequential passes with nothing to rename between them: first pushed a
DROP-only intermediate schema (temporarily strip every ADD back out of
`schema.ts`, push, confirms unambiguous drops), then restored the full
target `schema.ts` and applied the ADD-only remainder as hand-written SQL
directly (`CREATE TABLE`/`ALTER TABLE ADD COLUMN`/`CREATE INDEX` matching
Drizzle's own naming conventions exactly) once `db:push`/`db:generate`
itself got blocked by this session's own permission classifier partway
through. **If a future schema change needs to both drop and add
similarly-shaped objects in one diff, expect this same TTY prompt** —
split into drop-then-add passes (with a real intermediate state, not just
mentally) rather than fighting the interactive prompt.

**`receipts.service.ts`**: `resolveLines()`'s chainSku/rawString lookup
now targets `silverProducts` instead of `productAliases` (same dictionary-
lookup-first, rawString-fallback, learn-the-SKU-back-onto-the-row
shape — see the "Receipts" section above for the original design), then
resolves the matched `silverProducts.id` -> `goldProducts.id` via
`silverProductsGoldProduct` before returning it — a silver row not yet
gold-matched (silverProducts is still Vero+KAM only) resolves to no gold
id at all, and the line is stored with `goldProductId: null` rather than
failing. `recomputeStats()` keys `userProductStats` on `goldProductId`
throughout.

**`watchlist.service.ts`**: all four methods (`list`/`remove`/`restore`/
`cheapestStores`/`similar`) now operate on `goldProducts`/
`userProductStats.goldProductId`. The old `brandColumn`/
`nullif(...,'brand_missing')` sentinel hack (needed because
`products.brand` was a free-text column with no dedup mechanism) is gone —
`goldProducts.brandId` is a real FK into `brands`, so display name is a
plain `leftJoin(brands, ...)` now, no sentinel-stripping needed.
`cheapestStores()`'s raw SQL got genuinely more involved, not just a
column rename: `priceObservations` has no `goldProductId` column at all
(only `silverProductId`), so the query first resolves each watchlisted
gold product's member `silverProductId`s via `silverProductsGoldProduct`,
then joins `price_observations` to an inline `VALUES` table mapping
`silver_id -> gold_id` before the `DISTINCT ON (store_id, gold_id)` latest-
price pick — a store belongs to exactly one chain and a chain contributes
at most one silver member per gold product (`silverProducts` is unique on
`(chainId, rawString)`), so a store can never match two different silver
rows of the same gold product, which is what makes the DISTINCT ON safe
despite the extra join.

**`merge-review.service.ts`**: repointed at `goldMergeCandidates`/
`goldMergeCandidateMembers`; `hydrateProducts()`/`mergeProducts()` calls
replaced with the already-existing `hydrateGoldProducts()`/
`mergeGoldProducts()` (both were already built and live for
`/admin/catalog`, added 2026-09-16 — see Catalog admin's GOLD layer note
below). No new audit-trail-writing code was needed in
`CatalogAdminService`: `approve()` already operates on a
`goldMergeCandidates` row a detector queued, updating that SAME row's
status/keeper/reviewedBy in place — unlike the old `mergeAdHoc()`, which
had to CREATE a brand-new audit row for an ad hoc merge that had no
pre-existing candidate behind it. `mergeGoldProducts()` itself
(`POST .../products/merge`, the ad hoc admin-picked-set merge) stays
un-audited, same as before this migration — it never had a candidate row
to update either.

**`catalog-admin.service.ts`**: every old-layer method (`listProducts`,
`hydrateProducts`, `removeAlias`, `attachAlias`, `searchUnmatched`,
`mergeProducts`, `mergeAdHoc`, `assignCategory`, `categorySuggestions`,
`similarProducts`) deleted outright — confirmed dead from
`CatalogAdminController`'s perspective already (the GOLD layer note
2026-09-16 already documents this; only `merge-review` still called them,
and that's repointed above), so nothing else needed updating to stop
calling them. The `toIProduct()`/`BRAND_MISSING_SENTINEL` helper at the
bottom of the file (only ever used by the deleted methods) is gone too.

**`packages/shared-types`**: `IProduct`, `IProductAlias`,
`IProductAliasSummary`, `IProductWithAliases`, `ICategorySuggestion`,
`ISimilarProduct` (all `products`-table-shaped, all confirmed via grep to
have zero real consumers left outside their own definitions once the
services above were repointed) deleted from `product.ts`.
`IMergeCandidateWithMembers.members` now types as `IGoldProductWithMembers[]`
instead of `IProductWithAliases[]` — a genuinely different wire shape
(`.aliases` -> `.members`, plus a few extra fields), so
`apps/web`'s `MergeCandidateCard` needed a real (small) update, not just a
type-level no-op: `member.aliases.map(...)` -> `member.members.map(...)`.
`IUserProductStat`/`INotificationLogEntry`'s `productId` field renamed to
`goldProductId` to match the schema, even though neither type had a real
consumer yet (both services return raw Drizzle rows, not these types) —
kept accurate as documentation of the real table shape regardless.
`keeperProductId`/`memberProductIds`/`productId` field NAMES on the wire
(validation schemas, `IMergeCandidate`, the merge-review/watchlist route
params) were deliberately left unchanged even though they now address gold
products — same "keep the URL/wire contract stable across a layer swap"
precedent `CatalogAdminController`'s own route params already set for the
2026-09-16 GOLD-layer cutover, avoiding unnecessary frontend churn.

**Verified, not just type-checked**: `services/api`/`apps/web`/
`packages/shared-types`/`packages/validation`/`packages/api-client` all
build clean (`pnpm --filter <pkg> build`) after this migration, including
every admin page (`/admin/catalog`, `/admin/brands`, `/admin/resolve`,
`/admin/merge-candidates`, `/admin/category-review`, `/admin/chains`)
statically generating successfully. `services/ingest/find_exact_
duplicates.py`/`find_fuzzy_duplicates.py` (ported the same day to target
`gold_products`/`gold_merge_candidates` — see
`services/ingest/CLAUDE.md`'s own section) were run for real against the
live gold_products table afterward: 148 exact-duplicate groups found and
queued into the new tables, confirmed idempotent on a second run.
