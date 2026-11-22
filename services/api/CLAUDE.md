# CLAUDE.md

Guidance for Claude Code when working in `services/api`. See the root
`CLAUDE.md` for the product, the monorepo, and why this is Drizzle and
Fastify. Keep this file current in the same change that makes it stale.

This file describes the service as it is now plus the gotchas that still
bite. It used to be a dated log (1,300 lines); the incidents behind each
rule, with real numbers, are in `git log -p -- services/api/CLAUDE.md`.

## Commands

Run from `services/api/`, or `pnpm --filter api <script>` from the root.

```
pnpm start:dev     # nest start --watch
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
`INGEST_UV_BIN` are optional (ingest scheduler). The `db:*` scripts use `node --env-file-if-exists=.env`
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
`silverProducts` (+ `silverProductsStaging`, `brandAliasesStaging`),
`goldProducts`, `silverProductsGoldProduct`, `goldProductBarcodes`, `productData`,
`goldMergeCandidates`/
`goldMergeCandidateMembers`, `categoryReviewCandidates`, `goldCategoryHints`, `goldSizeReviews`, `qualityReviews`,
`appUsers`, `receipts`, `receiptLines`, `userProductStats`,
`notificationLog`, `chainDepartmentStats`/`unconfirmedPrices` (home page
stats), and the pipeline run tables `ingestRuns` (+
`ingestRunChains`), `silverRuns`, `goldRuns` (migration 0049).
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
`role` is put in the JWT at login, so a role change needs a fresh login.

### Auth (`auth`)

`POST /auth/register`, `POST /auth/login`, `GET /auth/me`. bcryptjs hashes,
JWTs via `@nestjs/jwt`. `JwtAuthGuard` sets `request.user = { sub, email,
role }`; `@CurrentUser()` reads it. Not built yet: email verification,
password reset, refresh tokens. Add them the way preprop's `apps/api` does
(tokens carry a `purpose`).

### Receipts (`receipts`)

`POST /receipts` (`{ qrPayloadBase64, ocrLines }`), `GET /receipts?limit=&offset=`,
`GET /receipts/spending`, `GET /receipts/:id` — all scoped to the caller.

- The phone sends raw OCR lines and QR text; all parsing is server-side in
  `receipt-parser.helpers.ts`, so it lives in one place. It's tested on
  real receipts from Spar, Zegin, dm, KAM and Vero (`receipt-parser.spec.ts`).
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
  from its first real receipt.
- Upload: dedup on `(deviceSerial, receiptNumber)`. An existing `ok`
  receipt is returned; the same user's non-`ok` receipt is replaced (a
  retake); another user's is a 409. `parseStatus` is `ok` only when line
  totals add up to the total within 0.5 ден (KAM rounds the total to the
  whole denar). VAT is derived from line VAT classes.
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
  product listed under two OCR spellings is fine). Then to gold via `silverProductsGoldProduct`. No model calls in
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
- `userProductStats` is recomputed per resolved line, from `ok` receipts
  only, best-effort.
- **Cut names the user picks**: `GET /receipts/:id/lines/:lineId/suggestions`
  lists the chain's listings that start with an unmatched line's text (the
  same prefix search as the automatic cut-name pass), with gold name and
  latest price, price matches first. `POST .../match {silverProductId}` takes
  the pick (same chain only, must be in gold): sets the line's gold product,
  writes the receipt's code onto the listing when it has none, and counts an
  `ok` receipt's line in `userProductStats` if it was unmatched. Same-price
  flavours (Stobi Antigona, Nimm2) can only be told apart this way.
- Responses go through `receipt-mappers.helpers.ts` (numerics to numbers,
  ISO timestamps). `spending` is declared before `:id`.
- `receipt_lines` has no position column, so `GET /receipts/:id` doesn't
  guarantee the printed line order; add one if the UI needs it.
- Tests: `receipts.service.spec.ts` uses a fake Drizzle builder, no DB.

### Watchlist (`watchlist`)

No table of its own: the watchlist is a user's `userProductStats` rows with
`muted = false`, filled by receipt uploads and by the web's product-card
heart: `POST /watchlist/:productId` follows (upserts a 0-purchase row, or
unmutes; a later receipt fills the counts in), `GET /watchlist/products` pages them like
`/landing/products` (LandingService.products with `followedBy`: only
released gold with a photo and a price today shows), `GET /watchlist/ids` lists the
followed ids. `DELETE /watchlist/:productId` mutes, `POST .../restore`
unmutes (404 if never bought).
`GET /watchlist/cheapest-stores` ranks stores for the user's basket from
each store's latest in-stock price within `FRESHNESS_WINDOW_DAYS` (7);
stores with partial coverage are included. Vero's prices count whatever
their `in_stock` says (its "Не" isn't "not sold"), and
`stores.excluded_from_comparison` stores are left out. `GET /watchlist/:productId/similar`
is same-category gold products. Raw `sql` is used where the builder can't
express it (`DISTINCT ON`); smoke-test raw SQL against real data. Not built:
promo matching, push notifications.

### Catalog admin (`catalog-admin`, `/admin/catalog`)

Gold-layer catalog surgery for `apps/web`'s admin pages:
- Categories tree with counts; gold products by category/subcategories,
  search (tries the other script too, `mk-translit.helpers.ts`) and size;
  remove a member into its own gold product, attach an unmatched silver row,
  merge gold products, change category, category suggestions and similar
  products (GiST trigram KNN).
- Brands: list/count (by product count, `checkRelatedProducts` flag), create,
  partial `PATCH` (website, description, notes, manufacturer, store-brand
  chain), products of a brand, merge (drops a member alias the keeper
  already has, because `brand_aliases.raw_text` is unique), logo/image
  upload.
- Manufacturers: list, create, update, brands of a manufacturer.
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
  immutable`) and old versions are deleted there too. The database keeps
  the local path; switching links to R2 is `services/ingest`'s
  `upload_images_to_r2.py --rewrite-urls`. A failed copy only logs a
  warning (the script sends what's missing); without the settings uploads
  stay local.
- **Gold product images** (`gold_product_images`, several per product, in
  `position` order): `POST /admin/catalog/products/:id/images` (multipart,
  raster only, 1600/320 px into `data/uploads/products/<gold id>-<hash>.webp`,
  R2 folder `products/`), `POST .../images/url` (`{url, primary?}`, stored as
  given), `PATCH .../images/order` (`{imageIds}`: every image once),
  `DELETE .../images/:imageId` (an uploaded file goes with it). Each returns
  the hydrated product, which carries `images`. `gold_products.image_url`
  is always the first image's URL (null when none): every write re-syncs
  it, here and in `services/ingest/gold_images.py`; never write it alone.

### Chains admin (`chains-admin`, `/admin/chains`)

List chains, partial `PATCH` (website, enabled), logo/image upload. Same
shape as the brand endpoints.

### Quality review (`quality-review`, `/admin/review`)

Random spot-check samples instead of queues: `GET gold?mode=random|low_confidence|cross_chain|price_spread&chain=`,
`GET silver?mode=random|undetermined_brand|undetermined_sale_type|unmatched`, `GET counts`,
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
  most chains first. The files wait in `data/uploads/suggestions/` (local,
  never sent to R2). Accepting resizes the file like an upload (1600/320 px
  webp in `data/uploads/products/`, R2 copy) and adds it with source
  `search` and its source URL (no image cap); rejecting only marks
  the row. Either way the local file is deleted. The card's "Upload
  instead" sends the admin's own file through the normal gold image upload
  and then rejects that suggestion; "Upload image" only uploads.
- Brands: the count only; the page samples them through Quality review's
  `undetermined_brand` mode.
The lists are `limit`/`offset` paged. `SECOND` is a reserved word in
Postgres: don't use it as a column alias.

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
chain (`HERO_CHAIN_SLUGS` first in that order, then the rest by size; a
non-hero chain with nothing to show is left out): highlights from the latest
`chain_department_stats` day (`pickHighlights()`: cheapest / most promotions
/ most choice rank the hero chains only, every chain can get below market
and top discount; up to 3 rows,
one per department, cheapest > most promotions > below market > most choice
> top discount; "cheapest" needs 3+ chains with an index and an index under
1; `top_discount` ranks nothing, it fills chains that win little). Each
highlight carries up to 12 products (the web shows 4) that back it (`departmentProducts()`,
released gold with an image): a price claim gets products cheaper than
their cross-chain median (2+ chains, at least half of it), the others get
promotions (discount 10-70%, widely sold first); price and choice claims
top up from the other list. A highlight with no
product is dropped. Plus the chain's flyers from its latest
`fetch_flyers.py` run that haven't expired, by `position`. No auth; cached in memory for 10
minutes. Data comes from `services/ingest`'s `chain_stats.py` and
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

**Unconfirmed prices** (`unconfirmed_prices`, written daily by
`services/ingest`'s `chain_stats.py` for the stats day) never count as
cheapest: the deals, the deals' offers and the hero's department products
leave them out; `products()` (compare list, product page, watchlist) keeps
them as the last offers with `unconfirmed: {stores, stores30d}`, outside the
market median and the chain list's "under the market" group.

Every landing product carries `imageUrls` (`gold_product_images` by
position, `attachImages()`) and its `brand` (name, English name, logo;
`attachBrands()`). `GET /landing/products?departmentId=&chain=&q=&page=&pageSize=`
is the compare list: every comparable product that day (priced like the
deals, any department) with every chain's price, paged (24 by default, 60
max). Unfiltered, products on promotion at any chain come first (widely
sold, then the deeper cut), then the rest by chains selling; with `chain` (slug) only what
that chain sells, at its own price, its promotions first, then where it's
under the market median, then the rest. `q` keeps products whose
Macedonian or English name has every word, in either script (catalog
admin's `searchVariants()`). Postgres sorts and pages (LIMIT/
OFFSET, `count(*) over ()` for the total; offers come back as a `json_agg`
mapped by `compareProduct()`), so nothing is cached in the API; images load
per page. `brandId` and `categoryId` (a subcategory) narrow it to one brand
(the web brand page).

`GET /landing/brands/:id` is the brand page's header: the brand
(description, website, logo), its manufacturer (`manufacturers.description`,
0064, empty until a description run is approved), its own-label chain, its
subcategories with released-product counts, and up to 30 similar brands
(released products in the same subcategories, ranked by the smaller side of
each shared subcategory, logos first; own labels left out); cached 10 minutes
per brand. `GET /landing/products/:id` is one released product (404
otherwise): images, size label (`sizeLabelOf()`, `size_value` is per item),
category, brand and maker, every chain's price that day (`products()` with
`onlyGoldId`, so it's priced exactly like the cards), its
`gold_product_dietary` facts (posno derived by `posnoOf()`; halal and
`kosher_certified`, 0064, only from a certificate), and ingredients and
nutrition by barcode, `product_label_data` before `product_data`. When any
of that came from Open Food Facts, `dataCredit` says so and the page must
show it (ODbL).

`GET /landing/chains/:slug` is the chain page: the enabled chain (404
otherwise), its highlights and flyers taken from the cached hero slide (so
they match the home page; empty when the chain has no slide), and its
stores (not `excluded_from_comparison`) with coordinates from
`services/ingest`'s `geocode_stores.py`. `approximate` is
`geocode_confidence < 0.9`; a label repeated as address or town is dropped
(`toChainStore()`), and `cities` counts the towns left.

`GET /landing/sitemap` lists every public page for the web's sitemap.xml:
released gold with an image (`productPage()`'s filter), the brands that have
one, and the enabled chains' slugs; cached for an hour.

### Health (`health`)

`GET /health` runs `select 1` against Postgres.

### Ingest scheduler (`ingest-scheduler`)

`@nestjs/schedule` crons that `spawn()` `services/ingest`'s
`poll_daily.py` (every 30 min, 06:00-21:30: chains with a freshness probe, as soon as
their list is out), `run_daily.py` (11:00: the chains without one) and
`run_rs_daily.py` (11:15, only with `INGEST_RS_ENABLED=true`: off, MK
only for now) with `uv`, and `run_gold_daily.sh` (the passes across chains;
each chain already had silver and its own gold sync inside the import).
Gold starts once every chain is in: after each `run_daily.py` and
`poll_daily.py` it runs `day_complete.py` (exit 0 = today's run_daily
finished and every probed chain was ingested) and starts gold on the first
yes, 17:00 fallback; only `gold_runs` with source `scheduler` count as
"ran today" (per-chain syncs are `chain_sync`). Outside the MK queue: it
takes hours. Logs go to `data/logs/`. In-memory
flags keep a slow run from being started twice, and the two MK jobs go
through one queue so they never run side by side. All pipeline
logic stays in Python. **Off unless `INGEST_SCHEDULER_ENABLED=true`**, so
starting the API for admin work doesn't import prices; the startup log says
which. Every cron is pinned to Europe/Skopje, so the server's own time zone
doesn't matter. Don't add OS cron entries for the same scripts.
For the deployed server (not deployed yet):
- **One scheduler instance.** If the API runs as several instances, set
  `INGEST_SCHEDULER_ENABLED=true` on exactly one; only that instance marks
  `running` rows as interrupted on startup.
- **`INGEST_CATCH_UP_ENABLED=true`**: on startup, `run_daily.py` (after
  11:00, gold follows it) or, when that already finished and every chain is
  in (or it's past 17:00), the gold run is
  started if today has no finished or running run of it, at most 3 starts a day. Leave it off with
  `start:dev`, where every edit restarts the API. Polls need no catch-up.
- **Missed-day check** at 22:00: chains with price lists in the last 7 days
  and none today are logged as an error and, with `ALERT_WEBHOOK_URL` set,
  posted there as `{ text }`.
The scripts are child processes of the API: **a `start:dev` reload (any
edit under `services/api/src`) kills a running ingest**, so check
`ps aux | grep -E 'poll_daily|run_daily'` before editing the API (a poll can
run at any half hour; Spar's takes ~40 min). They run with
`PYTHONUNBUFFERED=1`, so `data/logs/run_daily.log` fills as they go. Bulk
silver for a chain is not scheduled here (new listings get silver inside
each MK ingest).
Each run gets an `ingest_runs`/`gold_runs` row: opened before the spawn,
its id passed as `SMETKA_INGEST_RUN_ID`/`SMETKA_GOLD_RUN_ID` (`services/ingest/run_log.py` fills
`ingest_run_chains` stage by stage, gold steps and counts; `new_listings.py`
writes `silver_runs`), closed with the exit code. On startup rows (and chain
stages) still `running` become `interrupted`: a restart killed their script.
Serbia's run has a row but no per-chain stages.

### Pipeline runs (`pipeline-runs-admin`, `/admin/runs`)

Read-only, newest first, `limit`/`offset` paged; the web page polls every
30 s and has a tab per kind:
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
