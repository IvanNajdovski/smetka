# CLAUDE.md

Guidance for Claude Code when working in `services/api`. See the root
`CLAUDE.md` for the product, the monorepo, and why this is Drizzle and
Fastify. Keep this file current in the same change that makes it stale.

This file describes the service as it is now plus the gotchas that still
bite. It used to be a dated log (1,300 lines); the incidents behind each
rule, with real numbers, are in `git log -p -- services/api/CLAUDE.md`.

## Entry points

Three processes from one build:
- `dist/main` (`AppModule`, `pnpm start:prod`): the full API, admin and
  auth included. Local only; `apps/admin` and the local web use it.
- `dist/public` (`PublicModule`, `pnpm start:public`): what the deployed
  website needs: `landing`, `health`, `site-reports`' three POST routes,
  `auth` and `watchlist` (log in, saved products), `shop` (the shopping list's plan), `/uploads/`,
  CORS for `PUBLIC_CORS_METHODS` from `https://smetka.mk` and
  `https://www.smetka.mk` only (`CORS_ORIGINS`, comma-separated, replaces
  that list; `common/cors/cors.helpers.ts`), no multipart. To point a local
  `next dev` at the live API, go through the site's own `/api` rewrite
  (`API_INTERNAL_URL=https://smetka.mk/api`,
  `NEXT_PUBLIC_API_URL=http://localhost:<port>/api`): a direct cross-origin
  call from localhost is refused. Per-visitor limits (`common/traffic/`):
  keyed on `cf-connecting-ip`, per minute: searches for a whole barcode 20
  (any route's `q`), product routes 120, POST /shop/* 60, the rest 600; over it, 429 with `retry-after`. A request without that
  header is the site's own server (SSR, sitemaps) and is never limited;
  `/landing/sitemap` answers only it. Daily limits per visitor
  (`daily-usage.helpers.ts`, `DAILY_LIMITS`, per UTC day, an IPv6
  /64 is one visitor) count products served, not requests; over one, the log
  says so and `ALERT_WEBHOOK_URL` gets a message (masked IP, 10 a day at
  most), and only `TRAFFIC_DAILY_ENFORCE=true` answers 429. A new listing
  route goes in `LISTING_ROUTES`. Public listings end after
  `LISTING_MAX_PRODUCTS` (600, `@smetka/validation`), 400 beyond it; the apps
  page with `nextListingPage()`. Logs the busiest IPs and the day's usage hourly. Change a
  limit in `TRAFFIC_GROUPS`, checking a real browsing session's calls first
  (the home page alone makes ~20 listing calls). A module the public site
  needs goes into `public.module.ts` too; never admin. `receipts` is added
  only with `RECEIPTS_ENABLED=true` (the deploy sets it from the
  `NEXT_PUBLIC_RECEIPTS_ENABLED` variable).
  Registration is refused (403) unless `AUTH_SIGNUP_ENABLED=true`; login is
  rate limited per address and site-wide (`auth.constants.ts`, in memory).
  It needs `JWT_SECRET`/`JWT_EXPIRATION` (the NAS has its own secret).
- `dist/worker` (`WorkerModule`): the ingest scheduler, no HTTP (below).

## Commands

Run from `services/api/`, or `pnpm --filter api <script>` from the root.

```
pnpm start:dev     # nest start --watch
pnpm start:public  # node dist/public (after build)
pnpm build         # nest build
pnpm lint          # oxlint src/ test/
pnpm test          # vitest run
pnpm test:e2e      # needs Postgres (pnpm db:up from the root)
pnpm db:generate   # schema.ts -> SQL migration in ./drizzle/ (commit it)
pnpm db:migrate    # apply pending migrations
pnpm db:push       # dev only: sync schema.ts straight to the DB
pnpm db:studio
```

`.env` (copy `.env.example`) needs `DATABASE_URL`, `JWT_SECRET`,
`JWT_EXPIRATION`; `ConfigService.getOrThrow` fails fast if one is missing,
on purpose. `INGEST_SCHEDULER_ENABLED`, `INGEST_RS_ENABLED`, `INGEST_DIR`, `INGEST_LOGS_DIR`,
`INGEST_UV_BIN` are optional (ingest scheduler, read by the worker). The `db:*` scripts use `node --env-file-if-exists=.env`
rather than the `dotenv` package (it prints an ad banner aimed at AI agents).

## Conventions and gotchas

- **ESM / `nodenext`.** `"type": "module"`, relative imports with explicit
  `.js` extensions, no path alias (Nest's build doesn't rewrite one here).
  Some packages' named exports don't exist at runtime under ESM even though
  `tsc` accepts them: `postgres`'s `PostgresError` is
  `import postgres from 'postgres'; const { PostgresError } = postgres;`
  (see `common/utils/postgres-error.utils.ts`). Check a copied import under
  `pnpm start:dev`, not just `tsc`.
- `nest-cli.json` has `deleteOutDir: true`, so `tsconfig.json` keeps
  `incremental: false`; together they make `tsc` silently skip emitting.
- **Fastify, not Express.** Guards and decorators type against
  `FastifyRequest`. Uploads use `@fastify/multipart` (registered in
  `main.ts`) and `await req.file()`, not Nest's Express-only
  `FileInterceptor`. Files are served by `@fastify/static` at `/uploads/`.
- **`enableCors()` needs an explicit `methods` list.** `@fastify/cors`
  defaults to `GET,HEAD,POST`, which silently blocks DELETE/PATCH/PUT from a
  browser. `curl` ignores CORS, so verify non-GET/POST routes from a real
  browser or check the preflight's `Access-Control-Allow-Methods`.
  `www.smetka.mk` calls the public API cross-origin (`smetka.mk` doesn't),
  so test the site there too.
- **Validation pipes go on the parameter**: `@Body(new ZodValidationPipe(schema))`.
  A method-level `@UsePipes` runs on every parameter, including
  `@CurrentUser()` and `@Param()`, and rejects valid requests.
- `DatabaseModule` is `@Global()`; the client is injected as `'DRIZZLE_DB'`
  (`TDrizzleDB`).
- **Drizzle `sql` templates interpolate `${table.col}` without a table
  qualifier.** In a correlated subquery over a table that shares the column
  name, it binds to the inner table. Use `sql.raw('brands.id')` and check
  `.toSQL()`.
- **Trigram indexes**: GIN (`gin_trgm_ops`) serves `%`/`ILIKE` filtering;
  only GiST (`gist_trgm_ops`) serves `<->` KNN ordering. Check new search
  queries with `EXPLAIN ANALYZE`.
- **The site's product search** (`landing.service.ts` `searchFilter`) compares
  in one simplified spelling, `search_skeleton()` in SQL (migration 0097)
  and `searchSkeleton()` in TS, which must stay identical (the spec pins one
  string): Cyrillic, Latin with or without č/š/ž/ç/ë and ch/sh/zh meet.
  Every word must match, any order, in the gold's mk/en name, a
  `gold_product_translations` name (Albanian, Serbian) or the Albanian name
  of its own category (never a department: "qumësht" would bring all of
  dairy). Words of 6+ letters also match a near spelling (pg_trgm `<<%`,
  threshold 0.5), shorter ones only as typed ("milka" would otherwise find
  every "milk"). Such a search lists the closest spelling first
  (`searchCloseness`), then the usual order. Each word is one `id in (… union …)` list so every part
  uses its index; an `or exists` per row took ~1 s. The gold expression is
  the index's, so change both together.
- Workspace packages are consumed as built output: after changing
  `packages/*`, rebuild them, or `apps/web` keeps running the old client
  without any error.
- New routes that `apps/web`/`apps/mobile` call get a schema in
  `packages/validation`, a method in `packages/api-client` and types in
  `packages/shared-types`, in the same change.

## Database

`src/modules/database/schema.ts` is the source of truth, mirrored 1:1 by
`@smetka/shared-types`. Main tables: `chains`, `stores`, `fiscalDevices`,
the MK price tables `rawProducts`/`prices`/`priceStores`/`storeDays` (with
`stores.storeNo`; `docs/price-storage.md`; the `price_observations_v` view
gives daily rows in the old shape, `priceObservations` itself was dropped in
migration 0050), `rsPriceObservations`, `hrPriceObservations`,
`categories`/`categoryAliases`, `brands`/`brandAliases`, `manufacturers`,
`brandTranslations`/`manufacturerTranslations`/`chainTranslations` (migration
0066) and `categoryTranslations` (0067: per-locale `mk`/`en`/`sq` name and description that add to or override
the base columns; resolve with `LOCALE_FALLBACK`, never translate
`canonical_name`),
`goldProductTranslations` (0074: a gold product's name per locale, with
`source`/`source_url`; the first rows are cosmetics-market.com's own
Serbian-Latin names, source `cosmetics_market`, kept as found, not display
names yet). Locale `rs` (Serbian, data only; the site has mk/en/sq) falls
back to mk, then en.
`silverProducts` (+ `silverProductsStaging`, `brandAliasesStaging`),
`goldProducts`, `silverProductsGoldProduct`, `goldProductBarcodes`, `productData`,
`goldMergeCandidates`/
`goldMergeCandidateMembers`, `categoryReviewCandidates`, `goldCategoryHints`, `goldSizeReviews`, `qualityReviews`,
`appUsers`, `receipts`, `receiptLines`, `userProductStats`,
`notificationLog`, `chainDepartmentStats`/`unconfirmedPrices`/`goldChainPrices` (home page
stats and the day's precomputed chain prices), and the pipeline run tables `ingestRuns` (+
`ingestRunChains`, whose `archiveProgress` holds each store's download pages, migration 0085), `silverRuns`, `goldRuns` (migration 0049). `GET /admin/runs/ingest/:id/chains/:chain/stores` lists a chain's stores in one run (download state, parsed for the run's day); the day board carries the counts (`storeProgress`) and `runId`.
`silverProductsGoldProduct.movedAt`/`previousGoldProductId` are stamped by
a trigger whenever a link is re-pointed (merge, split, admin move). The run
that made a record (migration 0051): `rawProducts.ingestRunId`,
`silverProducts.silverRunId`, `goldProducts.goldRunId`, links'
`goldRunId`/`movedByGoldRunId`, set by services/ingest from its session
(the API sets none). What each column means is commented in `schema.ts`; how
the data gets there is `services/ingest/CLAUDE.md`.

- **Migrations don't reproduce the real database.** Several changes
  (0034-0040 and the 2026-09-19 gold cutover) were applied by hand or with
  `db:push`. A fresh `db:migrate` still has `receipt_lines.product_id`, the
  dropped `products`/`product_aliases`/`merge_candidates`, and no
  `gold_merge_candidates`. Use `db:push` for a new database until a
  catch-up migration exists, and write new migrations as real files.
- `drizzle-kit` can't answer its "created or renamed?" prompt without a TTY.
  If one diff drops and adds similar objects, split it into a drop pass and
  an add pass.
- `pg_trgm` is enabled by a hand-added line at the top of `drizzle/0000_*.sql`;
  keep it if that migration is ever regenerated.
- Postgres doesn't index foreign keys: index every new FK column (or lead a
  composite index with it).
- Timestamps aren't blanket: `createdAt` on insert-only tables, `timestamps`
  (with `updatedAt`) where rows are re-mutated.
- **Actor provenance** on `silverProducts`/`silverProductsStaging`:
  `createdBy`/`updatedBy` (FK to `appUsers`), `*ByProvider`, `*ByModel`,
  `updatedAt`, filled by the `stamp_row_actor()` trigger from the
  connection's `smetka.actor_*` settings. Automated writers are two seeded
  system users with fixed ids (`SYSTEM_USER_IDS` in shared-types, role
  `System`, login refused). **The API sets no session actor**: every API
  write to `silverProducts` must pass `updatedBy: <request user>,
  updatedByProvider: null` itself.
- `app_users.passwordHash` (and `verificationToken`) never leave the
  service; `IAppUser` doesn't have them.

## Modules

All admin controllers are guarded by `@UseGuards(JwtAuthGuard, AdminGuard)`.
`JwtAuthGuard` reads the account row on every request, so a role change or
disabling applies at once.

**Every admin list is paged in SQL** (user rule): `limit`/`offset` in, `{ items, total }`
out (`IPage`, or `IAdminPage` for the data sections). `total` comes from
`count(*) over ()` in the page query (or a count beside a builder query);
`common/utils/page.utils.ts` `pageTotal()` asks the first page for it when a
page past the end comes back empty. Never return a whole list for the web to
slice. Exceptions: typeahead pickers (top 10-20) and the gold detail's members.

### Auth (`auth`)

`register`, `login`, `me`, `forgot-password`, `reset-password`,
`verify-email`, `resend-verification`, `change-password`, `change-email`,
`delete-account`,
`export` under `/auth`. All POST/GET.
bcryptjs hashes, JWTs via `@nestjs/jwt` carrying `{ sub, email, role, tv, sid }`.

- **Logins end on purpose**: `tv` is `app_users.token_version` at login.
  `JwtAuthGuard` checks the row on every request (exists, not disabled,
  same version) and takes `role` from it. A password change or reset and
  an admin disabling the account bump the version. Tokens from before
  migration 0096 have no `tv` and count as 0.
- **Sessions** (`auth_sessions`, migration 0099): login and a password
  change return `{ accessToken, refreshToken }`. The access token lasts
  `JWT_EXPIRATION` (15m) and carries `sid`, the device's session; the guard
  refuses it once the session is revoked. `POST /auth/refresh` swaps the
  refresh token (32 random bytes, sha256 stored, used once) for a new pair
  in one UPDATE; a session lasts 60 days past its last refresh, a year at
  most. The token just replaced is kept as `previous_hash`: shown again
  within 60 s (two tabs) it's only refused, later it ends the session (a
  copy is in use). `POST /auth/logout` ends one device; a password change
  or reset, or an admin disabling the account, ends them all. Clients never
  refresh by hand: `@smetka/api-client`'s `tokenStore` does it on a 401.
- **Email tokens** (`auth_tokens`, purpose `reset` 1 h / `verify` 7 days /
  `email` 1 day, carrying `new_email`; the address changes only when that
  link is opened, through `verify-email`, and the old address gets a notice):
  32 random bytes in the link, only the sha256 stored, single use. Forgot
  password answers `{ ok: true }` whether or not the address has an
  account. Emails (`auth-emails.ts`, mk/en/sq) go through `MailService`
  (`common/mail`, SMTP via nodemailer, `SMTP_*`, `MAIL_FROM`; a message the
  first server refuses goes through `SMTP_FALLBACK_*` when set, `sendWithFallback()`); links open
  `PUBLIC_SITE_URL/<locale>/…`. Without `SMTP_HOST` nothing is sent and,
  outside production, the text with its link is logged.
- **Limits** (`auth.constants.ts`, in memory per process): login per sender,
  site-wide and per account; email requests per sender and per address
  (past the address limit forgot-password answers as usual and sends
  nothing); token tries per sender; sign-ups per sender and site-wide (each
  sends a confirm email, so the site cap stays under the mail quota).
- **Deleting** (`account-data.ts`, also used by Admin > Users): receipts and
  lines, followed products, notification log, then the user (lists, push
  rows, tokens cascade). Admin accounts are refused (their id is on review
  decisions): make them a user first. Emails are stored lower-case at
  sign-up; lookups are case-insensitive.

### Traffic (`traffic-admin`, local API only; migrations 0123, 0124)

`dist/public` gathers each visitor's and route's counts in memory
(`common/traffic/traffic-store.ts`), saves them every minute to
`traffic_visitors` / `traffic_routes` (UTC days, deleted after 30, as the
privacy page says), and reads `traffic_blocks` back at the same time: a
blocked visitor gets 403 from every route. It never fails a request: without
the database it warns, keeps the last blocks and the counts, and tries again.
At start, today's counts are read back into the daily limits. A block is a
whole address or one user agent on it (a shared IP). `GET /admin/traffic/visitors`
(`days` 1/7/30, `sort`, search by IP or browser, filters suspicious /
overLimit / blocked / shared / hosting), `/routes`, `/blocks`, `POST /blocks` (again: replaces length and
note), `DELETE /blocks/:id`. `reasons` says why a visitor is suspicious
(`traffic-admin.constants.ts`): over a daily limit, 20+ refusals, a script or
hosting address past 10% of a limit in a day, or anyone past half of one from
fewer than 5 browsers. Server-rendered pages aren't counted: they come
from the site's own server. Each browser gets a `client` label from its user
agent (`clientOf()`; the mobile app names itself `SmetkaApp/<version>`), and
each visitor a `network` (`networkOf()`, names in `networks.data.ts`) from the
AS number Cloudflare sends as `x-visitor-asn` (migration 0124). Both are only
shown to the admin: never let one lift a limit.

### Users (`users-admin`, local API only)

`GET /admin/users/page` (search by email; filters admin / disabled /
unverified; system actors never listed), `PATCH /admin/users/:id` (role,
disabled + reason; disabling bumps `token_version`), `DELETE
/admin/users/:id`. An admin can't disable, demote or delete themselves.

### Receipts (`receipts`)

**Photo reading** (`receipt-photo-reader.helpers.ts`): `POST /receipts` may
carry `photoJpegBase64` instead of (or with) `ocrLines`. With
`RECEIPT_PHOTO_READ_ENABLED=true` and `RECEIPT_GEMINI_API_KEY` (a paid
project's key; only outside production does the free `GEMINI_API_KEY` stand in), Gemini only copies
the printed lines (models `RECEIPT_PHOTO_MODELS`, default 3.5 then 3.1
Flash-Lite, two tries each on 429/5xx) and `parseReceiptBody` does the rest;
with both, the photo's parse wins unless only the OCR one adds up. Letting
the model build the items itself was half as accurate (20-photo test,
2026-12-03). Off or failing with no OCR lines: 503. At most 20 photos
in 24 hours per account and 400 for everyone (`RECEIPT_PHOTOS_PER_USER`,
`RECEIPT_PHOTOS_PER_SITE`, in memory, a restart forgets them); past that the OCR
lines count, or without them a 429 with `code: receipt_photo_reads_spent`,
and the app and site offer to read the photos on the device. A phone's camera loses
the code's receipt number (`parseQrPayload` leaves `receiptNumber` out): it
is then read in print, beside ДАТУМ (`printedReceiptNumber`, which also
undoes a slashed zero read as 8/6 where the code's surviving bytes show it);
not readable is a 422 with `code: receipt_number_unreadable`. The photo is never stored or logged. Fastify's body limit is 12 MB for them (`main.ts`,
`public.ts`). **Several photos of one long receipt** come as `photosJpegBase64`
(or `ocrPages`, text read on the device), top to bottom, at most 5; each is
read on its own and `receipt-stitch.helpers.ts` joins them: neighbours are
aligned on the rows they share, and between several ways to join, the one whose
items add up to the printed total wins (a product really bought twice stays
twice). It needs about two whole products repeated; photos sharing only half-cut
rows usually end as `total_mismatch`. The single `photoJpegBase64` / `ocrLines` stay for
installed apps. `receipt-photo-transcripts.spec.ts` holds real Gemini output.

Website scans come from Tesseract, which misreads more than the phone's ML
Kit: `receipt-ocr-repair.helpers.ts` turns 8/6 back into the receipt font's
slashed zero where qty x unit and the total need it (the fewest digit
changes over all lines and the total together; a lone-cent reading like
175,08 on an unchecked line or the total costs extra), fixes misread dates
(8/6 as 0, 0 as 2/8, 7 as 2), and maps a tax number with a digit or two wrong to the closest known one.
Tesseract also returns Cyrillic capitals as Latin look-alikes ("CANYH" =
САПУН): matching and suggestions retry a line read back as Cyrillic
(`cyrillicLookalikes`) when the name as read finds nothing.
`cleanOcrLine` strips edge junk and reads digit VAT letters (Б as 6/5/8/b,
А as 4). Each rule names the real receipt it came from in the code.

`POST /receipts` (`{ qrPayloadBase64, ocrLines }`), `GET /receipts?limit=&offset=&q=&chainId=`,
`GET /receipts/spending`, `GET /receipts/:id`, `DELETE /receipts/:id` — all
scoped to the caller. Summaries carry `matchedCount`; lines and suggestions
carry the gold product's `productNameEn` and `productImageUrl`.

- The phone sends raw OCR lines and QR text; all parsing is server-side in
  `receipt-parser.helpers.ts`, so it lives in one place. It's tested on
  real receipts from Spar, Zegin, dm, KAM, Vero and Ramstore (`receipt-*.spec.ts`).
- The parser tolerates a Latin-only OCR: `normalizeMarkerText()` maps Latin
  look-alikes to Cyrillic on a copy of each line before matching
  `ВКУПЕН ПРОМЕТ`/`ДАТУМ`; `normalizeVatLetter()` maps VAT-letter
  look-alikes (no guess for Б/Г). Item text is never normalized. Receipt
  times are Skopje wall time (`zonedWallTimeToDate()`); spending months
  bucket `AT TIME ZONE 'Europe/Skopje'`.
- **Chain and store**: a known fiscal device (`fiscalDevices.serial`, from
  the QR) gives both. Otherwise the seller's tax number printed on the
  receipt (`ДАН.БРОЈ`/`ДДВ БРОЈ`, parsed as `taxNumbers`) gives the chain
  through `chainTaxNumbers` (migration 0047, seeded from real receipts; KAM
  prints two numbers), and the header address gives the store
  (`matchStoreByAddress`: street and house number, exactly one match). A
  store found that way is saved for the device. `receipts.chainId` keeps
  the chain when no store is found: only KAM, Ramstore, Vero and Montenegro
  have street addresses in `stores`; Zegin's branches are names (one is
  called "МОЈА АПТЕКА", printed on every Moja Apteka receipt, which is why
  addresses without a house number are ignored). Add a chain's tax number
  from its first real receipt (Ramstore: 0127). With no known number the
  printed shop name gives the chain (`chainByPrintedName`,
  `receipt-chain-name.helpers.ts`): exactly one chain named, and for names
  that are ordinary words (Дим, Виола, Амаро) an item the chain lists too.
  When no name fits and the shopper let Gemini read the photo, the model
  picks a chain from the shop lines (`receipt-chain-ai.helpers.ts`), also
  only with a listed item; without that consent nothing is sent. Such a store
  isn't saved for the device. Ramstore prints its seat
  above the store's address; the seat line is skipped.
- **Ramstore cuts names at 20 characters, mid-word** ("ПОРТО" / "КАЛ"):
  `joinNameLines` joins them without a space, for its tax number only.
- Upload: dedup on `(deviceSerial, receiptNumber)`. An existing `ok`
  receipt is returned; the same user's non-`ok` receipt is replaced (a
  retake), by a draft only once it's saved; another user's is a 409. `RECEIPTS_ALLOW_RESCAN=true` (local
  testing only, never deployed) replaces any existing receipt with the new
  parse, without counting an already-`ok` one in the stats again. `parseStatus` is `ok` only when line
  totals add up to the total within 0.5 ден (KAM rounds the total to the
  whole denar). VAT is derived from line VAT classes.
- **Drafts (website and app scans):** `draft: true` on upload stores the receipt
  with `saved = false` (migration 0084, default true for callers that
  leave it out) and its lines unmatched. The website and the app then call
  `POST /receipts/:id/lines/:lineId/resolve` per line (the upload's
  matching, one line at a time, for its "3 / 10" progress) and
  `POST /receipts/:id/save`, which settles `parseStatus` from the
  database-priced lines and counts an `ok` receipt's stats. Drafts are left
  out of the list, spending and stats, and `matchLine` doesn't count them;
  a re-upload replaces a draft. Scanning a saved non-`ok` receipt again
  puts the draft **beside** it (unique on serial, number and `saved`,
  migration 0121): only `save` replaces the saved one. Leaving the scan
  without saving calls `DELETE /receipts/:id/draft`, which never deletes a
  saved receipt and waits (row lock) for a `save` in progress; use it, not
  `DELETE /receipts/:id`, for every cleanup; one left behind by a closed tab or a killed app stays
  (nothing cleans them up yet).
- Lines resolve through `silverProducts` by `(chainId, chainSku)`, then by
  exact `(chainId, rawString)` (learning the SKU back onto the row), then by
  a script-blind key (`receipt-match-key.helpers.ts`: Spar prints Cyrillic
  receipts but publishes a Latin-typed price list) when exactly one listing
  of the chain matches, then by a strict near match for small wording
  changes (`receipt-near-match.helpers.ts`: word stems of 5 letters must
  match both ways, numbers must be identical, one winner only; КРОФНИ vs
  KROFNA), then by a cut-off name (`matchByPrefixAndPrice`: listings
  whose key starts with the receipt's, kept only if their price on the
  latest archived day up to 14 days before the purchase, at the receipt's
  store when known, equals the unit price; one left only), then by a
  receipt name longer than the listing (`matchByContainedAndPrice`: every
  word and number of a 3+-word listing is on the receipt, which adds at most
  2 words; any extra numbers; same price rule, one left only; KAM adds sizes
  and words like ФИЛЕТА). Both price checks fall back to the chain's other
  stores when the receipt's store didn't list that item in the window
  (`storeOrChainPrices`): KAM drops shelf items from a store's list. Last,
  an abbreviated name (`matchByAbbreviationAndPrice`,
  `receipt-abbrev-match.helpers.ts`; dm: "ПАУЧ ПРА/БАН/ЈАБ 100Г"): receipt
  words must start listing words in order, at least 3 matched and at most 3
  words left over on both sides together, same numbers, the receipt's price;
  of those only the fewest-leftover ones are kept (another flavour of the
  same line scores worse), and they must share one gold product (the same
  product listed under two OCR spellings is fine). Last of all, for badly read website
  scans (`MAHAAPHHA` = МАНДАРИНА), `matchByFuzzyAndPrice`: the chain's 15
  listings most similar to the line (pg_trgm `similarity()` on
  `fuzzyMatchKey()`: look-alikes read as Cyrillic, script-blind letters,
  b/v, l/m, z/k and f/g folded on both sides (Б, Л, Ж, Г read as B, M, K,
  F), word breaks kept; at least 0.25), kept if priced at the receipt's price
  (8s and 6s also read as 0) on any day from 14 days before to 4 days after
  the printed date (the OCR misreads dates too: 28 read as 26 is still a
  real day); the most similar one wins if it leads the next by 0.1, or they
  share a gold product. A real KAM website scan went from 2 to 18 of 19.
  No trigram index on `silver_products.raw_string`: it scans the chain's
  rows per unmatched line. Then to gold via `silverProductsGoldProduct`. No model calls in
  the request path; an unmatched line keeps `goldProductId: null`. The key lookup scans the chain's silver rows; add
  an expression index if receipts get slow.
- Item layouts the parser reads (items start after `ДДВ БРОЈ`, end at a
  dashed separator or `ВКУПЕН ПРОМЕТ`). A line with a price and a VAT letter
  closes an item; the name is that line's text plus up to 3 name lines above:
  - Spar: no SKU; a quantity can end the name's first line
    (`КРОФНИ СО ШЕЌЕР   2 x 25,00`), else one unit.
  - KAM/Zegin: a standalone `0,574 x 55,00` line above the name (weighed
    goods, multiples). KAM can print footer amounts a line below their
    labels (`ВКУПЕН ПРОМЕТ` alone, the total on the next line).
  - Vero: `25768671   1 x 65,00` above the name (8-digit SKU, kept as
    `chainSku`); date line is `ДАТУМ 21-10-2026 ЧАС 18:42:38`.
  - dm: two-line names, and the price can sit on its own line (`229,00 А`).
- What matches: Spar's receipt text is usually its price-list text in
  Cyrillic (key match), and the near match covers small wording changes;
  all 14 real Spar lines resolve. KAM's 18 real lines: 16 resolve, and the
  other 2 aren't in its price list in that wording. Two more KAM receipts
  (store 24, Nov 2026): 21 of 24 with the purchase-day archive; left are a
  different size (ПЕЧУРКИ 300ГР vs 400ГР), a pack KAM doesn't list (Haribo
  185ГР) and a reworded name (БИСКВИТ vs КЕКС). Vero prints names cut
  to about 20 characters and its price list has no SKUs; the cut-name pass
  brings the real Vero receipt to 4 of 8. Flavours at one price (Nimm2 Meki
  Кола/Овошни/Физи) stay unmatched, and a stale archive misses changed
  prices, so this pass needs daily ingest to work well.
  Zegin and dm reach gold since 2026-11-01. The real dm receipt (#0069,
  11 lines) matches 10; the one left (Balea UV fluid) isn't in dm's list.
- **A matched line is priced from the archive, not the OCR**
  (`withDatabasePrice`): the read price only helps find the product. The
  line gets the listing's price from 14 days before to 4 days after the
  date (store, else chain) that the read price could be (as read, or with
  8s and 6s as zeros), else its latest price closest to the read one, and
  `lineTotal` = qty x that price; the totals check runs on those. No archive
  price leaves the read one. A user's pick (`POST .../match`) is repriced
  the same way, and a `total_mismatch` receipt that then adds up becomes
  `ok` (`settleIfAddsUp`, its matched lines counted in the stats). The read
  price isn't kept.
- A row holding two printed items (website OCR joins close lines: "... 45
  52,08 д ВЦ САПУН ...") is split after the first one's VAT letter before
  parsing (`splitMergedItems`).
- `userProductStats` is recomputed per resolved line, from `ok` receipts
  only, best-effort.
- **Cut names the user picks**: `GET /receipts/:id/lines/:lineId/suggestions`
  lists the chain's listings that start with an unmatched line's text (the
  same prefix search as the automatic cut-name pass), closest price first;
  when none does, up to 8 listings sharing at least half its words (and 2),
  most shared first, same price on top (`similarCandidates`). With gold
  name, photo and latest price. `POST .../match {silverProductId}` takes
  the pick (same chain only, must be in gold): sets the line's gold product,
  writes the receipt's code onto the listing when it has none, and counts an
  `ok` receipt's line in `userProductStats` if it was unmatched. Same-price
  flavours (Stobi Antigona, Nimm2) can only be told apart this way.
- `POST /receipts/:id/save {notFollowed?}` does everything in one
  transaction: store, replace the earlier scan, stats, follow the matched
  products (the answer's `addedCount`: how many weren't there yet). `notFollowed` are those unticked in the scan. A
  new one is counted but gets a muted row; one the user already had is left as
  is. **Scanned products are followed with the bell off** (`notify` false,
  user 2026-12-24: regular scans mustn't flood people), a heart with it on.
- `DELETE /receipts/:id` removes the receipt and its lines. If it counted
  (saved and `ok`), `rebuildStats()` starts its products' `userProductStats`
  over and replays the user's other `ok` receipts, in the same transaction.
  Rows keep their mute and alerts. A product no receipt holds any more loses
  its row only if that row is newer than the receipt and has no alert or
  mute: an older one was followed by hand (nothing records a follow as
  such, so one made between the scan and a later match still goes). A draft
  never touches the stats.
- `POST .../match` on an already matched line changes its product ("Change
  product") and moves the purchase with the same `rebuildStats()`, both or
  neither. It doesn't unlearn a code the old listing already has.
  `receipts-stats.spec.ts` runs both against Postgres (`SAVINGS_TEST_SOCKET`).
- Responses go through `receipt-mappers.helpers.ts` (numerics to numbers,
  ISO timestamps). `spending` is declared before `:id`.
  `GET /receipts/spending/breakdown?month=2026-12` splits one Skopje month by
  chain (receipt totals) and by department and subcategory (line totals);
  what no category explains is `uncategorized`; `days=` stops after the
  month's first days. `GET /receipts/spending/items?month=&categoryId=` is
  that category's products, or without a category the single lines no
  category explains. `GET /receipts` takes `month=` too.
- **Shifted names** (`receipt-shifted-names.helpers.ts`): the fallback
  Gemini model can put every price of a wrapped name one line too high, so
  each item starts with the end of the one above; a clearer prompt didn't
  help. A name line left over after the last price gives it away and the
  parser moves the lines back. Prices and the total are right either way,
  so `parse_status` stays ok.
- **Misread photos**: a brand off by a letter or two (`withKnownBrand`; the
  font's Ф: "ПРООКСИМО") is corrected to one the chain lists before the
  abbreviation step, and a date whose next anniversary was in the last 31
  days is read as that year (2026 printed, 2025 read: no archived prices).
- **Latin names and loose units** (`receipt-latin-match.helpers.ts`): Zegin
  prints its Latin listings in Cyrillic, letter by letter, with the unit in
  front ("ПАК-СЛЕЕПИ АЦУА ЦАРЕ БАБИ" = SLEEPY AQUA CARE BABY); the step
  `latin` folds both to one spelling. A pharmacy also sells single sachets:
  30,37 of a 911 den box of 30. When a pack's price over a whole count of 5
  to 100 gives the printed price to the cent, `receipt_lines.pack_units`
  (0126) holds that count and qty and prices stay per unit. Anything that
  sets a line against a pack's price must use `PACKS_BOUGHT` (qty /
  pack_units) or unitPrice x packUnits. A blister of 2 to 4 isn't guessed:
  it looks like a discount.
- **Match recording** (migration 0122): `receipt_lines.matched_by` is the
  automatic step that found the product (`ReceiptMatchStepEnum`; `none` = no
  listing, null = not tried or older), `hand_picked` that the user chose or
  changed it. `scripts/receipt-matching-report.sql` turns them into figures
  per chain. A new matching step in `resolveLines` needs its own enum value.
- `receipt_lines` has no position column, so `GET /receipts/:id` doesn't
  guarantee the printed line order; add one if the UI needs it.
- Tests: `receipts.service.spec.ts` uses a fake Drizzle builder, no DB.

### Watchlist (`watchlist`)

No table of its own: the watchlist is a user's `userProductStats` rows with
`muted = false`, filled by receipt uploads and by the web's product-card
heart: `POST /watchlist/:productId` follows (upserts a 0-purchase row, or
unmutes an existing row). Optional JSON `{ notify: boolean }` sets the bell
in the same write. Omitting it preserves the preference on existing rows
and uses the database default on insert. `GET /watchlist/products` pages them like
`/landing/products` (LandingService.products with `followedBy`: only
released gold with a photo and a price today shows), `GET /watchlist/ids` lists the
followed ids. `DELETE /watchlist/:productId` mutes, `POST .../restore`
unmutes (404 if never bought).
`GET /watchlist/cheapest-stores` ranks stores for the user's basket from
each store's latest in-stock price within `FRESHNESS_WINDOW_DAYS` (7);
stores with partial coverage are included. Vero's prices count whatever
their `in_stock` says (its "Не" isn't "not sold"), and
`stores.excluded_from_comparison` stores are left out. `GET /watchlist/:productId/similar`
is same-category gold products.

Raw `sql` is used where the builder can't
express it (`DISTINCT ON`); smoke-test raw SQL against real data. Not built:
promo matching, push notifications.

### Receipts: worth today

`GET /receipts` items and `GET /receipts/spending` carry `worthToday`
(`ReceiptsService.worthToday`): saved, parsed receipts priced on the latest
`gold_chain_prices` day, each matched line at qty × today's price at the
receipt's chain and at the cheapest chain; a line with no price there (and
an unmatched one) counts at what was paid, so totals cover the whole
receipt. `GET /receipts/cost-over-time[?receiptId=&weeks=]` goes back
further (gold_chain_prices keeps a week only): each matched line's chain,
priced weekly at the median of that chain's `price_stores` spans
(`receipt-cost.helpers.ts`: gaps carry the last price, weeks with no price
at all at either end are dropped).
`GET /receipts/inflation-by-chain` ("If you shopped only at…") prices the
same basket at each chain alone, now against 3, 6 and 12 months ago, from
`gold_price_history` (the price held longest in the week up to each date;
`receipt-inflation.helpers.ts`). Only products the chain priced on both dates
count, at least `INFLATION_MIN_PRODUCTS` (20) or the period is left out;
`noHistoryMonths` are the ones its archive doesn't reach. `totalHere` /
`totalUsual` say what those products cost now there and where they were
bought: rising least isn't being cheapest. About 60 ms for 81 products.
A listed or single receipt also gets `chains`: the receipt at every other
chain today (lines it lacks at what was paid), only chains carrying at
least half the matched products, cheapest first (all these counts are of
different products, one printed twice counts once); `saving`/`compared` cover only
the products both that chain and the receipt's own price today (today against
today, what the apps show). `GET /receipts/:id` also gives each matched line
its department (`category`, mk/en/sq), and carries
`worthToday` too, and the ok-status filter applies only to the all-receipts
figure (one receipt shows even when total_mismatch).
`usuallyCheaperCount` (list and one receipt) and each line's `cheaperAt`
(one receipt: every such chain, biggest saving first) come from `ReceiptsService.usuallyCheaper`: per matched
product, another chain cheaper than the receipt's chain by ≥3% and ≥1 den
in ≥75% of the last 8 weeks both sold it (≥4 such weeks), weekly medians
from `price_stores` like cost-over-time; thresholds `RECEIPT_CHEAPER_*` in
`receipt-parser.helpers.ts`. Not "cheaper today somewhere" (one of 19
chains almost always is): the user wants what's cheaper elsewhere most of
the time. About 75 ms for a 19-line receipt on the NAS.

**Printed prices are never changed.** Matching stores the chain's list price
for the purchase day in `receipt_lines.listed_price` (0088); `unit_price`
and `line_total` stay as printed. Receipts scanned before 0088 had prices
overwritten and keep them until rescanned.

### Watchlist notify (0089)

`user_product_stats.notify` (default true) is the bell on My products:
`GET /watchlist/quiet` (ids with it off), `PATCH /watchlist/:id/notify
{notify}`. The push sender honours it.

### Push (`push`, migration 0091)

`POST /push/token {token, locale}` stores the app's Expo push token in
`app_users.push_token` and the language to write in, `push_locale`. A
token moves to the account that registered it last. The app sends that only
when notifications are turned on or someone signs in; on launch it sends
`POST /push/token/renew {token, locale, previousTokens?}`, which updates a
registration that's still there and answers `{registered}`, so an old
"on" kept on a phone can't undo an Off. Each turning on or sign-in carries
an `attemptId`, which registers once (`push_attempts`, migration 0116):
repeated, it only renews. `POST /push/token/withdraw {attemptId}` uses one
up when it's turned off before being confirmed. `POST
/push/token/remove {token, userId}` clears it when notifications are turned
off or the user signs out, only while that account still has that token. It
takes no sign-in (the token is the proof), so the app can retry it later.
`DELETE /push/token` is for app builds from before it. It
runs in the API and the public API (`PushModule`).

The sender is `PushSenderModule` (worker, and `node dist/push-send
[day]` by hand). It's separate from `PushModule` because the route's
`JwtAuthGuard` needs the auth module, which the worker doesn't load. The
worker calls `sendDaily(today)` after each price refresh; only the first
one a day sends anything.

What it sends, from `gold_chain_prices` today against the latest earlier
day (released gold, enabled chains, first class, unconfirmed left out;
nothing on a first price day):
- a followed product (not muted, `notify`) whose lowest price fell at least
  3% and 1 den;
- a followed product that went on promotion today (10-70%, not on one the
  day before at that chain), at a chain from the user's saved receipts, or
  any chain when they have none;
- a shopping-list product that went on promotion today at one of those
  chains. The owner decided on 2026-12-03 that "near" means the chains
  from the user's receipts.

Only news since the day before counts, so a running promotion isn't sent
twice. Each user gets one notification a day (`push.helpers.ts`, tested):
- the best item is named with its price (a promotion also with its −%) and the
  rest counted, in the user's language;
- a tap opens the product, `/list` or `/followed`.

Every notification is a `push_notifications` row: title, body, items,
url, locale, status (`pending`/`sent`/`failed`/`dry_run`), Expo's ticket
id or error. The unique `(user_id, day)` row is claimed before sending,
which is the one-a-day rule. Each run also appends a line to
`INGEST_LOGS_DIR/push.log`.

Settings:
- `PUSH_ENABLED=true` turns the sender on; it's off by default.
- `PUSH_DRY_RUN=true` stores rows without calling Expo.
- `EXPO_ACCESS_TOKEN` is optional; it's needed once the Expo project
  enforces push security.
- `DeviceNotRegistered` clears the token.

Not built: Expo receipts (the second delivery check).

### Alerts, weekly savings and the web inbox (migrations 0103-0105)

Product alert rules live on `user_product_stats` (`alert_target`: null
the standard rules, 0 any drop, else a price; `alert_chain`/`alert_store`;
`alert_weekly`: Monday against the Monday before; `availability_alert`:
`{chain, stores, only}`, a product newly on a chain's or picked stores'
price lists, from `price_stores`/`store_days`, never read as stock).
`/savings` (`SavingsController`, signed in): `GET rules`, `GET
stores/:chain`, `PATCH rules/:id`, `GET lists/:id` (the list priced on the
latest `gold_chain_prices` day and 7 days before, lowest price anywhere,
every line; a missing price leaves that total null) and `PATCH lists/:id
{weekly}` (`shopping_lists.weekly_savings`). Schemas are in
`@smetka/validation` (`notification.ts`).

The web inbox: `PushSenderService` also writes `web_notifications` (one row
per user, day, kind and target; kinds `available`, `cheaper`, `promotion`,
`weekly`) for every user, not only those with an Expo token, when
`WEB_NOTIFICATIONS_ENABLED=true` (enabled by default in Compose after
applying migrations 0103-0105), and sends one browser pop-up per run through
`web-push` to each saved `browser_subscriptions` row of that user
(VAPID keys `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT`; none
set means inbox only). Kinds the user muted (`notification_preferences`)
are skipped, `browser_muted` ones stay out of the pop-up only. A 404/410
from the push service deletes the subscription. Only the browsers' own
push services are accepted as endpoints (`browserPushEndpointSchema`).
`/notifications` (`NotificationsController`, signed in): `GET` (30 a
page, `before`, `kind`, `unread=1`), `PATCH read` (`{id}` or
`{through}`), `GET`/`PATCH preferences`, `POST subscribe`, `status`,
`unsubscribe`. Weekly savings (Mondays) go to both the inbox and, with
`PUSH_ENABLED`, the app's daily push; neither the website nor the app
offers the switch since 2026-12-28, so no list has it on.

### Shopping lists (`shopping-lists`, signed in)

A signed-in user's saved lists for the website's `/list` (table
`shopping_lists`, migration 0087): `GET /shopping-lists` (last changed
first), `POST` (`{name, items?}` or `{name, fromFavourites: true}`, which
fills it from the user's un-muted `user_product_stats`, released gold only,
at most 60), `PATCH /:id` (name and/or every line, written whole),
`DELETE /:id`. Lines are one jsonb array in the web's list shape
(`IShoppingListLine`, `shoppingListLineSchema`); at most 20 lists a user.
A line's `qty` is whole pieces, or kilograms (0.01-99, to the gram:
`lineQtySchema`) when its product is sold by weight
(`gold_products.sold_by_weight`, migration 0115, filled by
`services/ingest/sold_by_weight.py`; prices of those are per kg).
`byWeight` on a line comes only from the database: `resolve_list_items()`
sets it on every write and read, and one sent by a client is dropped.
Trips (`trip_sources`, the website's /shop): `POST
/shopping-lists/organize` mode `trip` makes a list row holding the picked
lists' lines (summed per product, `quantities` applied) minus
`excluded`, plus `extras` (products no list has; a trip may have no lists
at all), with its `budget` and a snapshot of every source line (so left-out
products can be put back); finishing, Undo and expiry are below (a trip
with no lists finishes too). Only unfinished trips count
toward the 20-trip limit. The website
and the app show only the newest unfinished trip and never list trips.
Read-only sharing (migration 0095, `share_token`): `POST /:id/share` turns
the link on (keeps the code while it's on) and `DELETE /:id/share` turns it
off, so turning it on again makes a new code and old links stay dead.
Neither touches `updatedAt`. `GET /shopping-lists/shared/:token` needs no
account (its own controller, without the guard) and returns only the name,
lines and `updatedAt` (`ISharedShoppingList`), never the owner; a malformed
or unknown code is a 404.

Trips (`trip_sources` set) are finished through `POST /shopping-lists/organize`
(docs/shopping-flow.md section 5): `finish` archives the trip (history) and
never touches the lists it came from; `reopen` is its Undo. Only a trip's
lines are ticked: on an ordinary list `checked` is always returned false
(`toLines`), whatever an older app sent or an old row holds, and `reopen`
still accepts its `ticked` but ignores it. `relist` changes the
lists of a trip under way (`listIds`: all of them after the change): a dropped
list takes its share of each line, a picked one adds its lines, products
added by hand and other lines' ticks stay. A trip left 24 h
(`TRIP_EXPIRY_HOURS`) is finished the same way when the user's lists next
load (`expireTrips`, no sweep), dated 24 h after its last edit.
Rows are locked and re-read first, so another device's edit or finish wins.
Guests can't start trips, so there is no device-side expiry.
`shopping-lists.spec.ts` runs this against Postgres (`SAVINGS_TEST_SOCKET`).

### Shop (`shop`, public)

The website's shopping list lives in the visitor's browser; this module
answers where to buy it. No account. `POST /shop/plan` (`{ lat, lng } | {
town }` plus `items: [{ id, qty }]`, 1-300, qty 0.01-99; rate limited in memory
per sender, 30 per 10 min, and site-wide, 1,500, `shop.constants.ts`) and
`GET /shop/towns`:
the sent released products split over 1, 2 and 3 stores, never two of one
chain, all three plans in one response. `others`: one store per other chain (its shortlist's first: most products, nearest, cheapest) with its offers, for the one-store answer's comparison. Prices are per item; items carry
`quantity`, and subtotals and totals count it (`bestPlan`'s `qty` map, so a
quantity can change which store wins).
- `maxKm` (1, 3 or 5, with a location only): only exact pins within it,
  no unpinned town stores, no widening; the plans and `others` stay inside.
- Only exact pins (`geocode_confidence >= 0.9`) go on the map and the
  route, so a chain with a pinned store carrying any of the products drops
  its unpinned stores (a cheaper unpinned Vero 9 used to vanish from the
  map); chains with no pin there (Zur Market) keep them. Nearby, each stop
  then moves to its chain's nearest store with the same products for no
  more (the shortlist ranks a chain's stores by the whole list).
- A product goes only to a store whose own list has it on its chain's
  latest parsed day (`store_days`; `price_stores` spans, like the product
  page's stores). Not `chain_day_stores`' latest day: `chain_stats.py`
  copies a chain not parsed yet forward to the day, with no spans behind
  it, and the chain then dropped out of every plan. One-list chains (dm, Eurofarm: `chain_day_stores.stores
  <= 1`) price their `locator_only` stores from the list store; other
  chains use listed stores only. Google-closed and excluded stores are out.
- `excludeChainIds`: markets the shopper left out (their saved
  `IShopPrefs`) never enter a plan. Signed-in shoppers keep those prefs in
  `user_settings.shop_prefs` (migration 0113; `GET/PATCH /user-settings`
  `shop`, replaced whole); guests on the device.
- Nearby (the web rounds to ~100 m; POST keeps it out of URLs and logs):
  only exact pins (`geocode_confidence >= 0.9` or none) get a distance;
  most Nominatim pins (0.30) are a town's centre or the wrong town, so a
  store without an exact pin counts only in the user's town (the nearest
  exact pin's) and returns no `distanceKm` or coordinates. The reach widens
  over 2/4/8/15/30 km until it has 3 chains and everything findable within
  30 km (`pickRadius`).
- `shop-plan.helpers.ts` (pure, `shop-plan.helpers.spec.ts`): each chain's
  3 best stores (most products, then nearest/cheapest), then every
  combination: most products covered, then cheapest, then fewer stores,
  then nearer. A store that would get nothing makes it a smaller plan.
- **Trip distances** (`measureTrips`, docs/shopping-flow.md section 2):
  with a start point, every plan gets `trip` (the whole trip through its
  stops, OSRM's trip service through `ShopRouteService.tripKm`) and every
  store `trip` (start to that store alone, one OSRM table request,
  `distancesFrom`). One method for the whole answer: if OSRM misses any of
  them, all are straight lines (`shop-trip.helpers.ts`, shortest of every
  stop order), `method` says which. Kept to 10 m; the apps subtract before
  rounding. The answer itself (one store, or a split within 2 km) is the
  shared `shopOptions` in `packages/api-client`, so web and mobile agree.

**Car route** (`POST /shop/route`, `{ start?, stops }`, 1-3
pinned stops): `shop-route.service.ts` asks our own OSRM (`OSRM_URL`, the
root `docker-compose.yml`'s `osrm` service, North Macedonia only) for an
open trip: from the start when sent, else each stop tried first and the
quickest kept. Returns `{ route: { order, path, distanceKm, durationMin } }`,
or `{}` when `OSRM_URL` is unset, OSRM is down (4 s timeout) or there's
nothing to route; the web then draws straight lines. Stops never go to an
outside service. The NAS runs its own `osrm` container (deploy compose,
`OSRM_URL=http://osrm:5000`), like the root `docker-compose.yml` locally.

### Admin data lists (`silver-admin`, `gold-admin`, plus pages on catalog-admin and chains-admin)

The admin's five data sections share one contract: `search`, `filter` (quick
filter keys, comma list), `limit` (default 50, max 200), `offset`; the reply
is `{ items, total, filterCounts }` (`IAdminPage`), where `filterCounts` is
how many rows each quick filter would leave under the same search and filters.
Routes: `GET /admin/catalog/manufacturers/page`, `/admin/chains/page`,
`/admin/catalog/brands/page`, `/admin/silver` (+ `chainId`), `/admin/gold`
(+ `sort=warning`: newest open audit finding first; each row carries its
`warnings`, one per kind, `OPEN_WARNING_SQL`).
The older array endpoints stay for the pickers.
- **Search** goes through `common/search/admin-search.helpers.ts`
  `nameSearch()`. Every typed word must appear in one of the row's names,
  either as typed or in the other script (`mk-translit.helpers.ts`). Brands
  also match their aliases, and every entity matches its `*_translations`
  in any locale. A term of 6-14 digits also matches barcodes and chain codes
  exactly. Quick-filter SQL lives in each module's constants.
- **Silver**: `GET/PATCH /admin/silver/:id`. The PATCH covers names, brand
  (`null` sets `unbranded`), category (a subcategory, or the department
  itself for out-of-scope departments), variant, packaging, size fields,
  sale type, barcode and chain code. Changing a name clears its review flag;
  changing the size clears `bonus_value`; a clashing chain code returns 400.
  The detail lists each store's latest price span.
- **Gold**: `GET/PATCH /admin/gold/:id` (the same fields minus the
  listing-only ones; status is never set here). `GET /admin/gold/:id/link-check/:silverId`
  warns on a size or brand-family difference. `POST /admin/gold/:id/members {silverProductId}`
  links, `DELETE /admin/gold/:id/members/:silverId` unlinks one and
  `POST /admin/gold/:id/split {silverProductIds}` moves several together to
  one new product. They go through `common/gold-links/gold-links.helpers.ts`,
  as do the Listings tab's split and `catalog-admin`'s member remove and gold
  merge (`mergeGold`: listings, barcodes, images, image suggestions, diet
  facts, users' stats and receipt lines move to the keeper):
  - every link is `manual`;
  - an unlink records the rejected pair;
  - brand and category are recomputed on both products;
  - the only listing can't be unlinked, or moved by a link (merge instead).

  **Pack contents** (`gold_pack_items`, migration 0101): a gift or New Year
  pack's lines as the seller printed them, each optionally linked to the
  item's gold product. `POST /admin/gold/:id/pack-items {label, quantity?,
  itemGoldProductId?, sourceUrl?}`, `PATCH .../pack-items/:itemId` (label,
  quantity, `itemGoldProductId`; null unlinks) and `DELETE`; each returns the
  detail, which carries `packItems` and `inPacks` (packs listing this
  product). A pack can't hold itself. `mergeGold` moves both sides to the
  keeper (an item merged into its own pack is unlinked). The public
  `GET /landing/products/:id` carries `packContents` (lines, an item's
  product only when released with a photo) and `inPacks`. It also carries `partBrands` (the linked parts' brands in full, contents order, for
  the page's "About the brand" blocks), and list products (`loadBrands`) get `brands`, the same
  parts' brands, which the web shows instead of `brand`.

  Every section has an `unreleased` filter (To review's New tabs): silver
  with its check pending or flagged; brands, makers and chains on no
  released gold product.

  The "copyright conflict" filter covers images staged for replacing and
  images from `BLOCKED_IMAGE_HOSTS`. "Chain photo" covers KAM and Ramstore
  shop photos. Images keep their `catalog-admin` endpoints.

### Catalog admin (`catalog-admin`, `/admin/catalog`)

Gold-layer catalog surgery for `apps/web`'s admin pages:
- Categories tree with counts; gold products by category/subcategories,
  search (tries the other script too, `common/search/mk-translit.helpers.ts`) and size;
  remove a member into its own gold product, attach an unmatched silver row,
  merge gold products, change category, category suggestions and similar
  products (GiST trigram KNN).
- Brands: list/count (by product count, `checkRelatedProducts` flag), create,
  partial `PATCH` (website, description, notes, manufacturer, store-brand
  chain), distributors (`POST /admin/catalog/brands/:id/distributors`
  `{companyId, country, sourceUrl?}`, `DELETE .../distributors/:rowId`), products of a brand, merge, logo/image upload. A merge moves
  every row pointing at the member (silver and its staging, gold, aliases
  and alias staging, site reports; image suggestions and translations
  cascade), drops a member alias the keeper already has
  (`brand_aliases.raw_text` is unique), moves `brand_distributors` rows the
  keeper doesn't already have (same company and country), gives the keeper
  the website, logo, image, maker and English name it lacks, and keeps the member's name as
  an alias. A new FK to `brands` must be added to the merge.
- Manufacturers: list, create, update (incl. `kind`), brands of a manufacturer.
- **Companies** (`manufacturers`, migration 0092): `kind` is `manufacturer`,
  `brand_owner`, `distributor` or `both` (makes its own brands and
  distributes others': Swisslion, Montenegro) (`CompanyKindEnum`), null
  until reviewed; the maker review (applied 2026-12-04) set every company's. `brands.manufacturer_id` is the company behind the brand:
  for a distributor's own brand (Adrijus's "Zogi", Aktuel's "Delisimo") that
  is the distributor, since the real maker is unknown. `brand_distributors`
  (brand, company, `country` char(2): MK, else one of RS HR SI BA ME XK AL
  BG GR; `source_url` = the evidence; unique per brand, company and country)
  says who distributes a brand where. Public pages use `country = 'MK'`
  only; regional rows are for the admin and later use. The public pages
  label a `distributor` company "Distributor" instead of "Made by", and the
  brand's MK distributor "Distributed in North Macedonia by", both linking
  to the company page.
- Unresolved silver rows: resolve a brand (link/create/unbranded) and set
  the sale type (used by the Quality review silver cards).

Uploads (`common/storage/image-storage.helpers.ts`): rasters go through
`sharp` (EXIF rotate, fit inside 512 px for logos / 1600 px for images, no
upscaling, WebP) and get a small copy beside them, `<name>-thumb.webp`
(128 px for logos, 320 px for images; no column, derived from the URL by
`apps/web`'s `resolveThumbUrl()`). JPEG XL is accepted too: sharp's
prebuilt libvips has no libjxl, so `jxl-decode.helpers.ts` decodes it with
`@jsquash/jxl` (WebAssembly) to raw RGBA first. The type comes from the
file's bytes (`detectImageMimeType()`), since browsers send `.jxl` with an
empty or generic type. SVGs are sanitized with `sanitize-html` in `xmlMode` to an
allowlist (no scripts, handlers or external refs) and stored as-is. Names
carry a content fingerprint, `<id>-logo-<10 hex>.webp`, so a replaced image
gets a new URL and every cache can keep files for good; uploads from before
2026-11-11 have none and are never overwritten. Files land in the repo's
gitignored `data/uploads/`, and once the database points at the new one the
other versions of that file are deleted. A column holds either an external
URL or a relative `/uploads/...` path, and `apps/web`'s `resolveAssetUrl()`
tells them apart.
- **R2 copy** (`r2-mirror.helpers.ts`): with the four `CLOUDFLARE_R2_*`
  settings in `.env`, each upload is also put to the bucket as
  `<brands|chains>/<same name>` (`Cache-Control: public, max-age=31536000,
  immutable`) and old versions are deleted there too. When every file
  landed and `CLOUDFLARE_R2_PUBLIC_BASE_URL` is set, the database gets the
  public R2 URL at once (`uploadedImageUrl`); otherwise it keeps the local
  path, and `services/ingest`'s `upload_images_to_r2.py --apply
  --rewrite-urls` sends and switches it later. A failed copy only logs a
  warning; without the settings uploads stay local.
- **Gold product images** (`gold_product_images`, several per product, in
  `position` order): `POST /admin/catalog/products/:id/images` (multipart,
  raster only, 1600/320 px into `data/uploads/products/<gold id>-<hash>.webp`,
  R2 folder `products/`; an optional `sourceUrl` form field, sent before the
  file since `req.file()` only sees fields ahead of it, is stored as
  `source_url`: the page the photo came from, for credit or replacing it
  later), `POST .../images/url` (`{url, sourceUrl?, primary?}`, stored as
  given), `PATCH .../images/order` (`{imageIds}`: every image once),
  `DELETE .../images/:imageId` (an uploaded file goes with it, locally and
  on R2, unless another row still uses the URL: reused photos share one),
  `POST .../images/:imageId/replace` (multipart like the upload: the new
  file takes the old one's position, the old file is deleted the same way),
  `PATCH .../images/:imageId/flag` (`{replaceReason: string|null,
  sourceUrl?}`: `replace_reason`, migration 0068, stages an image for To
  review > Copyright, `GET /admin/catalog/image-flags`; null clears it). Each returns
  the hydrated product, which carries `images`. `gold_products.image_url`
  is always the first image's URL (null when none): every write re-syncs
  it, here and in `services/ingest/gold_images.py`; never write it alone.
  Each image row also carries `shows` (what the pack shows) and
  `sizeDiffers` (another size of the same pack, kept and badged "other
  size" in the admin; migration 0111). `shows_reviewed` (0112) says a photo
  review or the uploader confirmed the label: the upload takes an optional
  `shows` field (counted as reviewed), an accepted suggestion carries the
  found page's title (unreviewed). `GET /landing/products/:id` returns
  `imageAlts` (reviewed labels only, else null), the web's alt text for
  photos after the first; the first keeps the product name.

- **Logo plates** (`logo_on_dark` on brands, chains and manufacturers,
  migration 0069): a logo in light ink on transparency (Nescafé, Stokomak)
  is drawn on a dark plate, every other one on a light plate.
  `common/storage/logo-tone.helpers.ts` measures it on each logo upload
  (brand and chain; manufacturers have no upload yet, set by hand). No
  query selects the column: `LogoToneInterceptor` (on the landing,
  watchlist, shop, catalog-admin and chains-admin controllers) adds
  `logoOnDark: true` to any response object whose `logoUrl` is flagged,
  from a 10-minute cached URL set (`LogoToneService`, invalidated on
  upload). A new controller that returns logos needs the interceptor.

### Chains admin (`chains-admin`, `/admin/chains`)

List chains (all, for pickers; `page` for the Chains page), partial `PATCH`
(website, enabled), logo upload, `POST :id/ingest` (queue a manual
ingest, see the ingest scheduler) and `POST :id/ingest/stop`. Same shape
as the brand endpoints. Chains have no cover image any more: the
`chains.image_url` column is left over, nothing reads it.

Stores (migration 0100): `GET :slug/stores` (the admin's `/chains/<slug>`,
paged in SQL, filters differ / oneSource / noHours / closed) returns each
store with its three weeks from `store_opening_hours` (`site`, `google`,
`manual`) and its status; `PATCH stores/:storeId/status` sets
`business_status` and `business_status_manual` (the Google scripts then
leave it); `PATCH stores/:storeId/location` sets a person's pin (and
optionally the street) as `geocode_source = 'manual'`, confidence 1, which
the daily store upsert and the pin scripts keep. The admin parses what is
pasted (coordinates, a place link's `!3d!4d`, `@lat,lng`) in the browser;
a short maps.app.goo.gl link has no coordinates until opened. Both lists share `review-queue/store-hours.queries.ts`
(`storeHoursCte`): the weeks as JSON and a `reason` (differ, google_only,
site_only, no_hours, done = manual hours; null = chain and Google agree).
The chains' synthetic stores (national/online/company) are left out.
To review > Store hours (`GET/POST /admin/to-review/store-hours[/:storeId]`)
lists the non-agreeing stores; the POST replaces a store's `manual` week
(a day left out = unknown, no periods = closed, up to two periods).

### Quality review (`quality-review`, `/admin/review`)

Spot-check samples instead of queues: `GET gold?mode=random|low_confidence|cross_chain|price_spread&chain=&limit=&offset=`,
`GET silver?mode=random|undetermined_brand|undetermined_sale_type|unmatched&limit=&offset=`, `GET counts`,
paged like every admin list. "Random" is a fixed shuffle (`md5(id)`), not
`random()`, so pages hold still. To review's Brands tab is the only web user.
`POST :layer/:id {verdict: ok|wrong}` (stored in `quality_reviews`;
reviewed items never come back), `POST silver/:id/category`. Out-of-scope
departments are excluded. A gold product follows a silver category change
only when all its members agree.

### To review (`review-queue`, `/admin/to-review`)

Queues of decisions `services/ingest` left for a person, each with a count
(`GET counts`):
- `GET categories` / `POST categories/:goldProductId {categoryId}`: gold
  products whose silver members sit in different subcategories (live query),
  with the models' pick from `gold_category_hints` when
  `align_gold_categories.py` couldn't settle it; those come first. Settling
  moves every member and the gold product and drops the hint.
- `GET english-names` / `POST english-names/:id {canonicalNameEn?}`: rows
  with `canonical_name_en_review` set, gold-linked first, each with the raw
  names of the other listings in its gold product. Settling keeps or
  replaces the name, clears the flag and sets confidence 1.
- Brand doubts: `SilverReviewModeEnum.BrandDoubt` on the silver sample
  returns rows with `silver_products.brand_review` set, ordered by brand;
  marking the row reviewed or resolving its brand (`resolveBrand`, which also
  recomputes its gold products' brand) clears the flag. Set by hand-run
  brand-span passes, not the daily pipeline.
- `GET names` / `POST names/:id {canonicalName?}`: rows with
  `canonical_name_review` set (by `add_product_words.py`, with the judge
  model's verdict and name), gold-linked and "llm worse" first. Settling
  keeps or replaces the Macedonian name and clears the flag.
- `GET sizes` / `POST sizes/:goldProductId {size?, setMembers, canonicalName?, canonicalNameEn?}`:
  open `gold_size_reviews` rows (by `flag_gold_sizes.py`, daily), each with
  its `options` (stored / name / parser readings, price per kg/l/piece vs
  the category's typical, at most one `suggested`) and the members' sizes
  and median prices; suggested ones first. Settling sets the size on gold
  (and the members, unless `setMembers: false`), takes a new name, and
  stamps `resolved_at` plus `seen_size`/`seen_name`. `seen_size` is
  `size_value::text || ' ' || size_unit || ' x' || package_size`, the same
  string the flagger writes; change both together or settled rows reopen.
- `GET /admin/catalog/image-suggestions` / `POST .../image-suggestions/:id {accept, primary?}`
  (catalog-admin, shown on the Images tab; migration 0060): images a search
  found that nobody confirmed (`gold_image_suggestions`, added by
  `services/ingest`'s `suggest_gold_images.py`), grouped per gold product,
  most chains first. The files wait in `data/uploads/suggestions/`, with a
  copy on R2 under `review/` (read from there when the local file is
  missing; never an image column's value, migration 0093 refuses it); either
  decision deletes both. Accepting resizes the file like an upload (1600/320 px
  webp in `data/uploads/products/`, R2 copy) and adds it with source
  `search` and its source URL (no image cap); rejecting only marks
  the row. Either way the local file is deleted, and the response carries
  the product's images after the decision (`IImageSuggestionDecision`).
  The group's `currentImages` are full image rows (with ids), so the card
  lists every current image with a Remove button (the normal gold image
  `DELETE`). Its "Upload instead" sends the admin's own file through the
  normal gold image upload and then rejects that suggestion; "Upload
  images" uploads one or more files and touches no suggestion.
- `GET /admin/catalog/image-checks` / `POST .../image-checks/:id {action: keep|remove|move}`
  (catalog-admin, the Photo checks tab; migration 0110): photos that may
  belong to a listing that left their product. The trigger
  `queue_image_checks_on_listing_leave()` on `silver_products_gold_product`
  (after a re-point or a delete, so every split, unlink and move from
  Python or this API) queues the old product's photos that were found for
  that listing (`found_for_silver_product_id`, on images and suggestions,
  carried over on accept), or were added while it was there and its brand
  family differs from the product's (an unbranded listing never). It runs
  once the statement has finished and skips a product left with no
  listings, so merges queue nothing. Move puts the image on the listing's
  product now (dropping it there if that product already shows the file),
  Remove deletes it like the image `DELETE`; both close the image's other
  checks. `counts.imageChecks` counts pending ones with an image.
- `GET /admin/catalog/brand-image-suggestions` / `POST .../brand-image-suggestions/:id {accept}`
  (catalog-admin, the Brand images tab; migration 0073): logos and brand
  images a search wasn't sure of (`brand_image_suggestions`, kind
  `logo|image`, queued by `services/ingest`'s `suggest_brand_images.py`),
  grouped per brand, most gold products first. Accepting stores the file
  through the same path as a brand upload (`storeBrandAsset`: resize or
  sanitize, R2 copy, logo tone) and replaces the current logo or image;
  either way the local file is deleted. `counts.brandImages` counts brands.
- `GET /admin/catalog/image-suggestions/missing?department=meat|produce|fish&looseOnly=&limit=&offset=`
  (the No photo tab): gold products with no image in Meat, Fruit &
  Vegetables and Fish & Seafood (`MISSING_IMAGE_DEPARTMENTS`, root category
  English names), most chains first, in the Images group shape with no
  suggestions, so the same card uploads and removes. `looseOnly` (default
  true) keeps unbranded ones; `counts.missingImages` counts those.
- `GET /admin/catalog/image-suggestions/broken?limit=&offset=` (the Broken
  photo tab): gold products with an image on a local `/uploads/...` path
  (`BROKEN_IMAGE_URL`), which the public site can't show: an upload through
  an API without the `CLOUDFLARE_R2_*` settings keeps the file on that
  machine only. Same group shape and card as No photo (upload a new one,
  Remove the broken one); `counts.brokenImages` counts products.
- `GET listings` / `POST listings/:silverProductId {action: approve|split}`:
  gold products with listings `release_gold.py` flagged or hasn't checked,
  **one item per gold product** (`IListingCheckGroup`: `open` listings,
  flagged first, plus the live `others`); flagged products first. Settling
  is per listing; the page's "Approve all" sends one request each.
- `GET held-gold`: pending gold products with their `release_blockers`,
  closest to release first.
- Brands: the count only; the page samples them through Quality review's
  `undetermined_brand` mode (which takes `search` too).
`listings`, `held-gold`, `names` and `english-names` take
`reviewQueueQuerySchema` (`search`, chain `slug`, `blocker`, `limit`,
`offset`) and return `IAdminPage` (`items`, `total`, `filterCounts`: per
blocker, under the other filters; listings and held gold only). Search is
the shared `silverSearch`/`goldSearch`.
The lists are `limit`/`offset` paged. `SECOND` is a reserved word in
Postgres: don't use it as a column alias.

### Gold audit

`gold-audit` (`/admin/audit-findings`): To review > Audit. Lists open
`gold_audit_findings` with `score >= minScore` (the query's, else
`AUDIT_MIN_SCORE`, 4, which the review-queue `audit` count also uses), both products hydrated with
`hydrateGoldProducts`; `blocker` filters the kind, `product` keeps one gold
product's and `sort=newest` orders by when each was found. `POST :id/resolve` sets
`correct` or `fixed` with `resolved_by`. The nightly run never reopens a
`correct` finding; a `fixed` one found again with the same listings
reopens, so "Fixed" without a real split comes back.

### Merge review and category review (no web page)

`merge-review` (`/admin/merge-candidates`) and `category-review`
(`/admin/category-candidates`) serve the queues `services/ingest`'s
detectors fill (`gold_merge_candidates`, `category_review_candidates`).
Their web pages were removed 2026-09-30 in favour of Quality review; **the
modules and tables are kept on purpose so the pages can come back.**
- Approving a merge takes a reviewer-chosen subset of members and calls
  `CatalogAdminService.mergeGoldProducts()`. Rejected pairs are what
  `services/ingest` uses to never re-merge them.
- Category candidates carry a `kind` (`food_non_food`, `department`,
  `subcategory`, from `OUT_OF_SCOPE_MAIN_CATEGORY_NAMES` in shared-types,
  which mirrors `categorize.OUT_OF_SCOPE_MAIN_CATEGORIES`: change both).
  `bulk-approve` only accepts `subcategory`. Approval moves the gold product
  too when all its members agree (`syncGoldCategory()`).
- `category_review_candidates.productId` has no FK (it once pointed at two
  tables); re-check the row exists before writing.

### Landing (`landing`, public)

`GET /landing/hero`: the web home page's carousel (plus `brands`: the
`HERO_BRANDS` brands with the most released gold, with a logo, no chain
labels, for the ribbon), one slide per enabled
chain (paid places first: `chains.hero_position` 1-3, unique, set with
`PATCH /admin/chains/:id` `heroPosition`, which frees the place from its
holder, and the site labels them "Promoted"; every other chain is shuffled
anew on each request (`heroSlideOrder()`, after the 10-minute cache), so no
unpaid chain always leads; `HERO_CHAIN_SLUGS` only decides who gets a slide
without stats or flyers; each slide's chain carries `brandColor`,
`storeCount`, `productCount`; a
non-hero chain with no stats that day and no flyers is left out): highlights from the latest
`chain_department_stats` day (`pickHighlights()`: cheapest / most promotions
/ most choice rank the hero chains only, every chain can get below market
and top discount; up to 2 rows (`HIGHLIGHTS_PER_SLIDE`),
one per department, cheapest > most promotions > below market > cheapest_on
> most choice > top discount > only_here > range; "cheapest" needs 3+ chains with an index and an index under
1; `top_discount` ranks nothing, it fills chains that win little). Chains
outside the hero also get three counting facts that rank nothing (user,
2026-11-25; Amaro, Viola and Atanasovski had no promotions, no index under
the market and too few compared products for any other fact):
`cheapest_on` (products priced lower there than at every other enabled
chain, strictly, at least half the median; 5+), `only_here` (products no
other enabled chain priced; 5+) and `range` (the department's product count,
20+), bigger count first; they may also name `COUNT_FACT_DEPARTMENTS_EN`
(alcohol, tobacco, health), which deals don't use. Each
highlight carries up to 12 products (the web shows 4) that back it (`departmentProducts()`,
released gold with an image): a price claim gets products cheaper than
their cross-chain median (2+ chains, at least half of it), the others get
promotions (discount 10-70%, widely sold first); price and choice claims
top up from the other list. A highlight with no
product is dropped. Plus the chain's flyers from its latest
`fetch_flyers.py` run that haven't expired, by `position`, and the slide's
`brands`: the chain's `CHAIN_BRANDS` brands (with a logo) with the most
released gold it listed in the last 14 days (its own label counts, other
chains' don't). Each slide also gets `priceLevel` (`priceLevels()`: the
department price indexes weighted by products compared, 100+ compared,
and every department, most compared first) and `priceMoves`
(`priceMovesByChain()`: shelf prices, the regular price where on promotion,
of released first-class gold that moved over 1% between the oldest and the
newest of the chain's own kept `gold_chain_prices` days, 100+ products
priced on both, with the department that changed most). `GET /landing/hero/chains` is the quick part (chains, flyers,
day, all-brands `brands`; cheap queries) so the web draws the tabs before the
slow highlights. No auth. Both are cached in memory for 10 minutes; a stale
value is served while it rebuilds in the background, and the hero is built
once at start (`onApplicationBootstrap`), so only a request that beats the
warm-up waits. Data comes from `services/ingest`'s `chain_stats.py` and
`fetch_flyers.py` (daily gold run).

`GET /landing/deals` (the quick filters: departments and their deal counts,
and `total`) and `GET /landing/deals/page?departmentId=&page=&pageSize=`
(the deals, paged, 24 by default, 60 at most): the home page's deals
section. Promotions (same
pricing and discount band) on released gold with an image across enabled
chains: a product is a deal when its cheapest chain that day has it on
promotion; per highlight department (4+ deals to get a filter), widely sold
first, then deeper discount, every qualifying deal; without a department
the departments take turns (`interleaveDeals()`). Each deal has `offers`
(every chain's price, cheapest first, its own chain first:
`dealChainFirst()`). The full lists are built once and cached 10 minutes;
pages are slices of them.

**Prices come from `gold_chain_prices`** (migration 0080, one row per chain,
gold product and second-class flag for the stats day, written by
`services/ingest`'s `chain_stats.py`), never from `price_stores`: every
landing query reads it and checks gold status/image and chain `enabled`
live. Its fill decides which listings count (silver legacy/checked, compared
stores, price > 0.2), so a change to those rules goes in `chain_stats.py`.

**Unconfirmed prices** (`unconfirmed_prices`, written daily by
`services/ingest`'s `chain_stats.py` for the stats day) never count as
cheapest: the deals, the deals' offers and the hero's department products
leave them out; `products()` (compare list, product page, watchlist) keeps
them as the last offers with `unconfirmed: {stores, stores30d}`, outside the
market median and the chain list's "under the market" group.

**Store availability**: compare and deal offers carry `availability:
{stores, of}` from `gold_chain_prices.stores` and `chain_day_stores`
(migration 0081; `withAvailability()`), left out for a chain with one
national list (`of` 1) and for rows filled before 0081.
`GET /landing/products/:id/price-check` ("Is this a good price?") sets
today's cheapest offer against the last 30 days: each chain's daily median
from `gold_price_history`, the lowest across chains per day, then
lowest/good/usual/high against the median day (3% either way,
`priceCheckOf()`). Only chains priced on 80% of the days count; `{}` when
the cheapest today isn't one of them. `record` is the longest time today's
price is the lowest or highest of (`priceRecordOf()`: 30 days, 2, 3, 6, 12
months, or `since` the archive's first day, `PRICE_HISTORY_START`), by the
same rules; a time longer than the archive isn't offered, a price any chain
beat in that time is never the lowest (chains with little history too), and "highest"
compares only the chains selling it today (a cheaper chain out of stock
isn't a price rise).
**`gold_price_history`** (migration 0131): one row per chain, product and run
of days at one price, written nightly by `services/ingest`'s
`price_history.py`; it holds the days before today, `gold_chain_prices` has
today. A product missing there has no price check.
`GET /landing/products/:id/price-history` is the product page's graph: each
chain's price in steps (`priceHistorySteps()`), the same prices as the check.
A gap in a chain's archive carries the last price for up to
`PRICE_HISTORY_MAX_GAP_DAYS` (14), or any length when the price is the same on
both sides; otherwise the line breaks.
`GET /landing/products/price-checks?ids=` answers the same for the cards on
screen (up to 60, `{checks: {id: …}}`, none = left out). Each product's
answer is kept in memory for an hour
(`PRICE_CHECK_CACHE_*`). Clients ask through `priceCheckLoader`
(`packages/api-client`), which joins cards that appear together, and
`cardVerdict` says something only for an unusual price that is the
product's lowest today.
`GET /landing/products/:id/stores` lists, per chain (cheapest first), the
stores listing the product that day with their price, read from
`price_stores` for that one product (same listing rules as
`gold_chain_prices`): `chains` for the regular price, `asides` for the
second-class, short-dated and reduced rows (clients pick with api-client's
`offerStores`); store coordinates come with `approximate` (confidence under
0.9).

**Price spread and produce grade** (migration 0082, both precomputed by
`chain_stats.py`, read as columns): offers carry `priceRange: {low, high,
level}` from `gold_chain_prices.price_low/high` (`withPriceRange()`: 1-3
bars at `PRICE_RANGE_LEVELS`, none when they round to one denar) and, on
produce, `grade` (`ProduceGradeEnum`: 0 екстра, 1, 2, 3) from
`gold_chain_prices.grade`. `raw_products.produce_grade` is set by the
second-class trigger (`produce_grade()`); `second_class` is grade 2 or worse.

**Second-class produce** (`raw_products.second_class`, set by a trigger from
the chain's text, migration 0072: "2 КЛАСА", "НАМАЛЕН…", Zito's trailing
"Б", "Б КЛАСА" or "Б" before a grower's name (0125)) sits in the regular gold product. It counts only on Fruit & Vegetables
products (`gold_chain_prices.second_class`, set by `chain_stats.py`:
elsewhere "2 КЛАСА" and "Б" are part of names). Treated like an unconfirmed price: left out of the deals, their
offers and the hero; in `products()` a chain gets a separate offer row with
`secondClass: true`, listed last, outside the market median, the best cut
and the chain's own price (unless it's all the chain has).

**Short-dated stock** (`raw_products.short_dated` and `best_before`, same
trigger, migration 0117: Vero's "(КРАТОК РОК)", Zegin's leading "ROK
03.2027", Tinex's trailing "РОК" (0120)) works the same way in every department: `gold_chain_prices` splits
it off (`short_dated`, `best_before`), and the offer row carries
`shortDated: { until?: '2027-03' }`. Any query that filters `second_class`
filters `short_dated` too, and one that reads `raw_products` prices for a
comparison (shop plan, alerts, stores, price check, receipts' other chains)
needs `not r.short_dated`. Matching a receipt line to a listing by price
still sees them: people buy them.

**Reduced stock** (`raw_products.reduced`, same trigger, migration 0118:
Zito's trailing "-50%", Spar's "-30%", Tinex's "50% НАМАЛУВАЊЕ", and
Stokomak's leading "акција" (0119) and Spar's "30% POPUST" (0120); a trailing
percentage on a drink is its strength, not this) is one more such split:
`gold_chain_prices.reduced`, `reduced: true` on the offer, and `not
x.reduced` wherever a query says `not x.short_dated`. A promotion with a
regular price is a normal offer, not this.

**Discounts checked against the usual price** (migration 0132, written by
`services/ingest`'s `discount_check.py`): where a promotion names an old
price the chain didn't really charge before it, `gold_chain_prices.regular`
already holds the usual price (null when the promotion is no cheaper), so
every `regular > price` query, ranking and notification is right as it is.
Offers add `discountCheck` (`withDiscountCheck()`: the named price and
percentage, the usual price and its last day). A query that reads
`prices.regular_price` for display must pass it through `checkedRegular()`
with the chain's `usual` (product stores, shop plan).

Every landing product carries `imageUrls` (`gold_product_images` by
position, `attachImages()`) and its `brand` (name, English name, logo;
`attachBrands()`), or, only without a brand, its subcategory with its
department (`category`: a display fallback, never store it as a brand). `GET /landing/products?departmentId=&chain=&q=&page=&pageSize=`
is the compare list (`ids=a,b,…`, up to 300: only those, uncached, each with its `department` and `byWeight`: the shopping list's lines and groups): every comparable product that day (priced like the
deals, any department) with every chain's price, paged (24 by default, 60
max). The query reads every current store price (seconds), so
the controller goes through `cachedProducts()`: a page without `q` is
cached per query for `HERO_CACHE_MS` (stale-while-rebuild, at most
`PRODUCT_CACHE_MAX_ENTRIES` pages) and the home's first page is built at
start; searches and `followedBy` lists always run. Unfiltered, products on promotion at any chain come first (widely
sold, then the deeper cut), then the rest by chains selling; with `chain` (slug) only what
that chain sells, at its own price, its promotions first, then where it's
under the market median, then the rest. `q` keeps products whose
Macedonian or English name has every word, in either script (catalog
admin's `searchVariants()`). Postgres sorts and pages (LIMIT/
OFFSET, `count(*) over ()` for the total; offers come back as a `json_agg`
mapped by `compareProduct()`), so nothing is cached in the API; images load
per page. `brandId` and `categoryId` (a subcategory) narrow it to one brand
(the web brand page).

`GET /landing/brands` is the home brand section: brands with a logo (not a
chain's own label) ranked by released products with an image, optionally
within one department (`departmentId`), paged (`page`, `pageSize` default
2, up to 60 brands), plus the departments with at least two such brands;
both lists cached like the hero. `GET /landing/brands/:id` is the brand page's header: the brand
(description, website, logo), its manufacturer (`manufacturers.description`,
0064, empty until a description run is approved), its own-label chain, its
subcategories and total counting only products priced on the latest day
(`PRICED_ON_LATEST_DAY`, the compare list's rule, used by every brand and
company count so a chip or card matches the list it opens), and up to 30 similar brands
(released products in the same subcategories, ranked by the smaller side of
each shared subcategory, logos first; own labels left out); cached 10 minutes
per brand. `GET /landing/products/:id/similar?by=all` starts with the same
product in other sizes and packs (same brand, names at least 0.5 alike
without brand, size and pack: `similar-name.helpers.ts`), closest first, then
the rest of its subcategory; the other `by` options keep their own order.
`GET /landing/products/:id/redirect` is where a merged-away
product went (`gold_product_redirects`, migration 0090, filled by a trigger
on every listing move; follows chained merges; 404 unless the target is
public), for the web's 308. `GET /landing/products/:id` is one released product (404
otherwise): images, size label (`sizeLabelOf()`, `size_value` is per item),
category, brand and maker, every chain's price that day (`products()` with
`onlyGoldId`, so it's priced exactly like the cards), its
`gold_product_dietary` facts (posno derived by `posnoOf()`; halal and
`kosher_certified`, 0064, only from a certificate), and ingredients and
nutrition by barcode, `product_label_data` before `product_data`. When any
of that came from Open Food Facts, `dataCredit` says so and the page must
show it (ODbL). None of these (diet facts, ingredients, nutrition) is read
or sent while `PRODUCT_LABEL_ENABLED` (`landing.constants.ts`) is false;
turn it on together with the web's and the mobile app's. Barcodes are never
sent to the public.

`GET /landing/brands/directory` is the web `/brands` page: every brand with
a released product with an image (own labels and logo-less brands too) with
its count of products priced on the latest day (0 comes last), maker, how many chains priced it on the price day and
`BRAND_DIRECTORY_PRODUCTS` products (most widely sold, lowest first-class
price), most products first, an optional `departmentId` (only brands with
a product there; the cards' products and counts are from it too; the
response carries the department chips, cached), an optional `q` (the brand search's
either-script name/alias/translation match, `brandNameMatch`), paged in SQL
(`pageSize` up to 40), not cached. It's declared before `brands/:id`.
`GET /landing/brands/rows` is its "By category": every department (the
chips' order) with its `BRAND_ROW_SIZE` brands with the most products there,
each built as a directory page; cached and warmed at startup (declared
before `brands/:id` too).
`GET /landing/chains` is the web `/chains` page: every enabled chain with its
stores (the chain page's store rules: no excluded or permanently closed
stores, map-only branches for a nationally priced chain), by town then name,
its product and promotion counts on the price day and
`CHAIN_DIRECTORY_PRODUCTS` products at its own confirmed first-class price
(promotions first, then the most widely sold); chains with the most stores
first; cached like the hero.
`GET /landing/products/rows` is the web `/products` page: every department
(highlight departments first, then the biggest), or with `departmentId` its
subcategories (biggest first), each with `PRODUCT_ROW_SIZE` products (most
widely sold, then the deeper promotion). One query picks every row's
products and `products()` prices them all at once (its `goldIds` argument);
cached per department like the hero, the department rows warmed at start
(a cold build takes about 3 s). Declared before `products/:id`. With
`brandId`: that brand's products, a row per department like /products
(the brand page's "By category"), cached per brand (oldest dropped past
`PRODUCT_CACHE_MAX_ENTRIES`). `GET /watchlist/products/rows` builds the same
rows from one user's followed products (released or not, uncached).
Department rows also carry `subcategories` (each with its product count,
biggest first, from the same `cur` CTE) for the row's own chips.
Its stores carry `openDays` (`storeOpenDays`: today until the next sure
opening, the shop's Sunday and holiday rule included) for the app's map;
the phone's clock turns them into open or closed (`storeOpenNow`, api-client).

`GET /landing/chains/:slug` is the chain page: the enabled chain (404
otherwise), its highlights, flyers, `priceLevel` and `priceMoves` taken from the cached hero slide (so
they match the home page; empty when the chain has no slide), and its
stores (not `excluded_from_comparison`) with coordinates from
`services/ingest`'s `geocode_stores.py`. `approximate` is
`geocode_confidence < 0.9`; a label repeated as address or town is dropped
(`toChainStore()`), and `cities` counts the towns left.

`GET /landing/companies` is the companies directory: every company with a
page (the same rule as below), most products first, with brand and product
counts and its top 6 brands, `q` searched in its names and translations,
paged in SQL, not cached (declared before `companies/:id`). Its `departments` and
`countries` chips each count under the search and the other's pick (0 included, the
web hides those); only the unfiltered counts are cached.
`GET /landing/companies/:id` is the company page's header: the company
(name, `nameSq` from `manufacturer_translations`, kind, country, website,
logo, description), `madeBrands` (`brands.manufacturer_id`) and
`distributedBrands` (`brand_distributors`, MK; a brand it also makes shows
only under made), each with its count of products priced on the latest day, own
labels and brands without such a product left out (`companyBrandGroups()`),
the departments of those priced products and their total; 404 when no brand has
a released product;
cached 10 minutes per company. `GET /landing/companies/:id/deals` pages the
cached home deals (`IDealLists.every`: every deal, small departments too)
narrowed to those brands (`dealsOfBrands()`: widely sold, then the deeper
cut), so the rules are the home page's. `GET /landing/products?companyId=`
narrows the compare list to the same brands (`companyBrandIds()`). The brand
page's `distributor` is its MK `brand_distributors` row (the oldest).

`GET /landing/sitemap` lists every public page for the web's sitemap.xml:
released gold with an image (`productPage()`'s filter), the brands that have
one, the companies whose page has one (`companies`), and the enabled chains'
slugs; cached for an hour.

### Seasonal collections (`landing/collections.*`, `collections-admin`)

`GET /landing/collections` lists every collection (`collections.constants.ts`:
Posno, Fish for the fast, New Year packs, St Tryphon and Valentine's,
8 March, Ramadan and Bajram, Easter, Barbecue (1 May and summer), Summer,
School snacks, Winter preserves, Halloween, Cold season; every month has
at least one), in season first, each with its current or next season
(`collections.helpers.ts` `seasonOf()`: fixed civil dates, days from
Orthodox Easter, the Apostles' fast, or listed ISO dates; the four fasts are
the Macedonian church's, already in civil dates; Ramadan and Kurban Bajram
are listed per year to 2030 in `ISLAMIC_FEASTS`: extend it), today's public product
count, lowest confirmed first-class price and three photos; cached 10
minutes. `GET /landing/collections/:slug` adds its department counts and the
other collections in season. Products are the compare list's:
`GET /landing/products?collection=<slug>` (cache key includes it).
- A collection's `rule` is SQL over `g`, `c`, `d`, `dd` (gold, category,
  department, diet facts), written in the constants, never user input.
  Posno takes only products whose meat, dairy and egg facts are all known
  false (or the maker calls them посно), outside non-food, drinks, meat and
  fish, and drops names that say cheese, meat, fish or eggs unless they
  also say plant/posno: the diet facts called peppers stuffed with cheese
  dairy-free.
- **Corrections** (`collection_products`, migration 0106: slug, gold id,
  `included`): the admin's additions and removals on top of the rule.
  Until the table exists the rules alone apply (`hasCollectionCorrections()`
  asks again until it does), and the admin's writes answer 503. Both gold
  merges move a member's rows to the keeper (`mergeGold`,
  `build_gold_products.py`'s `move_collection_products`).
- Admin (`/admin/collections`, local API): `GET` (each with added/removed
  counts), `GET :slug/products?view=in|added|removed|all&search&limit&offset`,
  `POST :slug/products/:goldId {included}` (a correction that agrees with
  the rule is deleted instead), `DELETE :slug/products/:goldId`. A change
  drops this process's cached collection pages; the NAS's public API catches
  up within 10 minutes.

### Site reports (`site-reports`, public + `/admin/reports`)

"Report a problem" on the public product and brand pages, table
`site_reports` (migration 0077): the reasons ticked
(`ProductReportReasonEnum` / `BrandReportReasonEnum`), an optional note
(≤1,000 chars), for a price or chain problem the chain (kept only if it
lists the product), the site locale. No account, and nothing about the
sender is stored.
- `POST /reports/products` (released products only) and
  `POST /reports/brands`. Rate limited in memory per sender (first
  `x-forwarded-for` hop, else the socket: 10 per 10 min) and site-wide (300
  per 10 min), 429 past that; a filled hidden `website` field is a bot (400).
  `SiteReportsModule` (public) has only these; `SiteReportsWithAdminModule`
  (AppModule) adds the admin controller.
- `GET /admin/reports?target&status&reason&search&limit&offset`: newest
  first, `reason` a comma list (any of), with the open count per target and
  the count per reason. `PATCH /admin/reports/:id {status}`: resolved or
  dismissed stamps `resolved_at`/`resolved_by`; open clears them.
- A merged-away or deleted product/brand leaves the report with a null id;
  `target_name` keeps what it was called.
- **Chain requests** ("Store missing? Request it", migration 0078):
  `POST /reports/chains` (same rate limits and honeypot) stores a row with
  target `chain_request`: `target_name` = the name typed, `reasons` = the
  store kinds ticked (`ChainRequestKindEnum`), `town`, and `requester`
  (`shopper` or `owner`). Only an owner's request keeps `contact` (email
  or phone, required from owners by the schema) and `store_count`; a
  shopper's contact is dropped. The admin list takes `requester` as a
  filter.

### Health (`health`)

`GET /health` runs `select 1` against Postgres.

### Ingest scheduler (`ingest-scheduler`, runs in the worker)

**Not part of the API process.** `src/worker.ts` (`node dist/worker`,
`pnpm start:worker`; locally the systemd user unit `smetka-worker.service`,
log `data/logs/worker_service.log`) boots `WorkerModule` (config, database,
this module) with no HTTP server; `AppModule` doesn't import it. So
restarting or deploying the API (`smetka-api.service`) never touches a
running job, and the admin Runs page is unaffected (it only reads the run
tables). Same build, same `.env`, same working directory as the API.

`@nestjs/schedule` crons that `spawn()` `services/ingest`'s
`poll_daily.py` (every 30 min, 06:00-21:30: chains with a freshness probe, as soon as
their list is out) and `run_daily.py` (11:00: the chains without one), both
with `--no-silver` (archive + parse only), `run_rs_daily.py` (11:15, only
with `INGEST_RS_ENABLED=true`: off, MK only for now) with `uv`, and
`run_gold_daily.sh` at 00:30 with `SMETKA_DAY` = yesterday (silver for that
day's new listings, then every gold pass). Once every chain is in (after
each `run_daily.py` and `poll_daily.py` it runs `day_complete.py`: exit 0 =
today's run_daily finished and every probed chain was ingested; 17:00
fallback) it refreshes the site's prices once (`chain_stats.py --day
<today>` + `fetch_flyers.py`, no run row, `prices_refresh.log`); a chain not
in by then keeps its earlier prices, and a poll that brings in more parsed
stores (`store_days`) after the refresh refreshes them again. Only
`gold_runs` with source `scheduler` count as "gold ran tonight". Gold is
outside the MK queue: it takes hours.
- **Slow chains** (`SLOW_CHAINS`, Tinex: ~2,000 pages paced 20 s apart,
  ~12.5 h): the 11:00 run takes `--except=tinex`, and a second 11:00 job,
  `run_daily_slow` (`run_daily.py --no-silver tinex`, log
  `run_daily_slow.log`), runs in a queue of its own beside the MK queue, then
  refreshes prices. Catch-up checks each job on its own. "Ingest now" sends
  Tinex to that queue too (a run row of its own when the request also names
  other chains), so it never holds up the other chains or the polls. When
  Tinex was in the 11:00 run, its one process held the MK queue all day:
  the next 11:00 run was skipped and the polls waited behind it.
- **Manual ingest** ("Ingest now" on the admin Chains page):
  `POST /admin/chains/:id/ingest` inserts an `ingest_runs` row with job
  `manual`, status `queued` and `requested_chains` (migration 0083; 409
  when that chain already has one queued or running, or a scheduled run is
  still downloading or parsing it). A cron here picks queued rows every
  minute and claims each (`running`) only when its turn in the MK queue
  comes, so a request behind the 11:00 run stays `queued`. It runs
  `run_daily.py --no-silver <slugs>` with that row's id, then refreshes
  prices if today's refresh already ran. Nothing runs while the worker is
  off or disabled; the row waits.
- **Stop ingest** (`POST /admin/chains/:id/ingest/stop`): a queued request
  for the chain becomes `stopped` at once; a running run covering it
  (its manual run, or the 11:00 run/poll still on its archive or parse)
  becomes `stopping`. A cron here kills that run's script every minute
  (ingest scripts are spawned `detached`, in their own process group, so
  `-pid` ends Python's workers too; SIGKILL after 30 s) and closes it
  `stopped`, unfinished chain steps `interrupted`. A `stopping` row with no
  live script in this worker is closed straight away. Stopping the 11:00
  run stops all its chains.

Logs go to `data/logs/`. In-memory flags keep a slow run from being started twice, and the two MK jobs go
through one queue so they never run side by side. All pipeline
logic stays in Python. **Off unless `INGEST_SCHEDULER_ENABLED=true`**, so
starting a worker by accident doesn't import prices; the startup log says
which. Every cron is pinned to Europe/Skopje, so the server's own time zone
doesn't matter. Don't add OS cron entries for the same scripts.
On the NAS (`deploy/synology/docker-compose.yml`'s `worker`, the
`smetka-server` image, `deploy/README.md`): the image mirrors the repo
under `/app` (`services/api` is the working directory, `/app/data` is the
NAS data folder), `uv run` uses the environment shipped in the image
(`UV_NO_SYNC`, no network), and `SMETKA_DB_DIRECT=1` makes
`run_gold_daily.sh` and `scripts/db-snapshot.sh` use `psql`/`pg_dump` on
`DATABASE_URL` instead of the local compose's container. The deploy job
skips restarting it while a run is in progress.
- **One worker.** Run exactly one worker with
  `INGEST_SCHEDULER_ENABLED=true` (API instances can scale freely); only it
  marks `running` rows as interrupted on startup.
- **`INGEST_CATCH_UP_ENABLED=true`**: on startup, `run_daily.py` (after
  11:00) or, between 00:30 and 11:00, the night gold run is
  started if today has no finished or running run of it, at most 3 starts a day. Polls need no catch-up.
- **Missed-day check** at 22:00: chains with price lists in the last 7 days
  and none today are logged as an error and, with `ALERT_WEBHOOK_URL` set,
  posted there as `{ text }`.
The scripts are child processes of the worker: **restarting the worker
kills a running ingest or gold run**, so check
`pgrep -af 'poll_daily|run_daily|run_gold'` first (a poll can run at any
half hour; Spar's takes ~40 min). The worker only needs a restart when this
module or something it imports changed; API restarts are always safe. They run with
`PYTHONUNBUFFERED=1`, so `data/logs/run_daily.log` fills as they go. Bulk
silver for a chain is not scheduled here (new listings get silver in the
night run).
Each run gets an `ingest_runs`/`gold_runs` row: opened before the spawn,
its id passed as `SMETKA_INGEST_RUN_ID`/`SMETKA_GOLD_RUN_ID` (`services/ingest/run_log.py` fills
`ingest_run_chains` stage by stage, gold steps and counts; `new_listings.py`
writes `silver_runs`), closed with the exit code. On startup rows (and chain
stages) still `running` become `interrupted`: a restart killed their script.
Serbia's run has a row but no per-chain stages.
`ingest_runs.status` is also `queued` for a manual request not yet
started, and `stopping`/`stopped` for Stop ingest (no migration: the column
is free text).

### Web shops (`landing/online-shops.queries.ts`, migration 0128)

`onlineOffers` on the product page: the chains' web shops that have it in
stock (`online_prices`, written by ingest's `online_shops.py`), one line a
chain, cheapest first, at most 3 days old. A price reaches its product
through the listing it was matched to (`chain_id` + `raw_string`), so merges
and splits need nothing. They stay out of `offers`, "cheapest", the market
price and shop plans' totals. `POST /shop/plan` answers `online` beside its
plans: the one web shop with at least half of the list (over its smallest
order, not an excluded chain), its subtotal and what delivery adds
(`shop-online.helpers.ts`). Eurofarm shows in both: its price list is its web
shop's, so its ordinary offer counts like any other. The chain page carries
`onlineShop` (link, delivery terms; an unknown term is absent).

### How old a chain's list is (`common/chain-lists`)

A successful ingest isn't proof of new prices: KAM saves the same list under
a new date every day. `chainListDate()` takes the last day an import read
rows, or the date printed on the list (`ingest_run_chains.as_of`) when that
is older. More than 3 days old: the product page's offers and the shop
plan's stores carry `listDate` ("price from 9 December"). From 3 days on the
admin gets `listWarning` (`same_list` or `no_list`). Prices, "cheapest" and
plans are not affected. Chains that print no date (dm among them) can only be caught when
the import itself fails.

### Pipeline runs (`pipeline-runs-admin`, `/admin/runs`)

Read-only, newest first, `limit`/`offset` paged; the web page polls every
30 s and shows one list of the picked kinds. The lists take
`pipelineRunsQuerySchema`: `chain` (slug: ingest runs that archived it,
silver runs that built rows for it or left it on quota, gold runs that
linked or moved its listings) and `failedOnly` (failed/interrupted/quota;
ingest also when a chain stage failed).
- `GET /?kinds=ingest,silver,gold` (all when left out;
  `allRunsQuerySchema`): the picked tables as one list of `{kind, run}`,
  paged in SQL over a `union all` of each table's own filters
  (`ingestWhere` / `silverWhere` / `goldWhere`, shared with the per-table
  lists); `job` and `activeOnly` narrow the ingest runs only.
- `GET day?day=YYYY-MM-DD` (Skopje, default today): per enabled chain, the
  ingest row that did the work (else its latest poll), the silver rows that
  day's silver runs built, listings first seen that day without silver,
  links that day's gold runs made, and in-scope silver of that day not in
  gold; `state` from `dayState()` (helpers, spec'd). Plus the day's
  scheduled gold run (`evening`) and whether run_daily finished. Silver
  and gold runs aren't per chain: this counts the rows carrying their ids.
  `day`, `at` are keywords-ish in Postgres: alias them with `as`.
  `listWarning`: no new price list for 3 days or more (below).
- An ingest run stored as `failed` whose chains all finished, some in and
  some failed, is sent as `partial` (`ingestRunStatus()`); the row keeps
  `failed`, so SQL filters on status don't know `partial`.
- `GET ingest?job=&activeOnly=true`: runs with their chains' probe, archive
  and parse stages (`activeOnly` hides polls where nothing was due).
- `GET silver`, `GET silver/:id/items`: the silver rows created between the
  run's start and finish (or now), with brand, category, size, variant.
- `GET gold`, `GET gold/:id/items?kind=new_gold|joined|moved`: links created
  or moved in the run's window, with the gold product and where a moved one
  came from (null name: the merge deleted it).
Items are the rows carrying the run's id. Runs from before migration 0051
have none; for them the rows created (or moved) in the run's time window
are shown. Silver and gold runs have a `source` (ingest/scheduler/manual).
A failed gold run carries `logTail` (its log's last 15 lines, read from
`INGEST_LOGS_DIR`; ingest logs are shared append files, so they get none).
