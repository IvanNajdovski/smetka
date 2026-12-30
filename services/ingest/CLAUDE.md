# CLAUDE.md

Guidance for Claude Code when working in `services/ingest`. See the root
`CLAUDE.md` for what the product is and how this service fits the monorepo.
Keep this file current the way the root file asks.

This file describes how things work **now** and the gotchas that still
apply. It used to be a dated log of every session (4,000+ lines); that
history, with every incident and real number, is in `git log -p --
services/ingest/CLAUDE.md`. When you fix something, update the rule here;
don't append a diary entry.

## Basics

- Python 3.12, managed with [uv](https://docs.astral.sh/uv/). Not a pnpm
  workspace member. Setup and run commands: `README.md`.
- `db.py` is a thin `psycopg` wrapper reading `DATABASE_URL` from `.env`.
  `db.connect(provider)` also stamps the connection with the actor
  (`SMETKA_ACTOR`, default `claude-code`; the ingest worker sets
  `ingest-scheduler`), the LLM provider and model. A `stamp_row_actor()`
  trigger fills `created_by*`/`updated_by*` on the silver/gold tables from
  that, so scripts never set those columns by hand. LLM scripts pass their
  `--provider`.
- Logs and progress files go under the repo's gitignored `data/logs/`.
  Every costly run ends with **write, confirm (query row counts), snapshot**
  (`pnpm db:snapshot`); see the root `CLAUDE.md`.
- Most write scripts are a dry run by default and need `--apply`. Read the
  dry run before applying.
- Step-by-step workflows are skills in `.claude/skills/`: `add-chain`,
  `silver-for-chain`, `brand-fix-pass`, `data-snapshot`, `gold-daily-check`.
  Keep the steps there and the rules here.

## The pipeline

```
archiver.py  ->  data/archive (raw files, content-addressed)
parse.py     ->  raw_products, prices,      one row per listing, per distinct price,
                 price_stores, store_days   per unchanged span at a store, per store file
build_silver_products.py -> silver_products one row per (chain, raw_string):
                                            brand, variant, size, category, name
build_gold_products.py   -> gold_products   one row per real product across chains
```

- **Daily order: archive + parse by day, silver + gold at night.** The
  worker runs `run_daily.py` and `poll_daily.py` with `--no-silver`: as
  soon as a chain's download ends it is reseeded and parsed, nothing more
  (`chain_pipeline.after_parse()` returns at once without silver; run by
  hand without the flag, it still builds that chain's silver and gold sync).
  Once **every chain is in** (`day_complete.py`: today's `run_daily.py`
  finished and every probed chain is in today's poll state; normally by
  ~16:30) the worker refreshes the site's prices (`chain_stats.py --day
  <today>` and `fetch_flyers.py`, log `prices_refresh.log`), 17:00 at the
  latest; new listings have no gold yet, so they show from the next day.
  At **00:30** it runs `run_gold_daily.sh` with `SMETKA_DAY` = the day
  before: `new_listings.py <day>` (silver), then every gold pass, then
  `chain_stats.py --day <day>` again. `run_daily.py <chain> [<chain>…]`
  ingests just those chains (probed ones too): the admin's "Ingest now".
  The scheduler's catch-up after a restart passes `--missing-only`: only
  chains with no `store_days` for today (re-parsing an existing day is the
  slow rebuild path; a full catch-up kept the NAS's CPU full for hours).
- **One gold writer**: per-chain syncs and `run_gold_daily.sh` share
  `data/logs/gold.lock`. The gold job waits for it; a per-chain sync never
  does (a poll mustn't sit behind a 1.5-6 h gold run) and skips, leaving
  its rows to the gold job's own `sync`. Per-chain syncs open `gold_runs`
  with source `chain_sync`; the scheduler only counts `scheduler` runs as
  "gold ran today". Gold's model is `gemini-3.1-flash-lite`
  (`chain_pipeline.GOLD_MODEL`), set for the child process, since
  `new_listings` puts silver's model in the environment.
- **MK daily** (`run_daily.py`, scheduled by `services/api`'s
  `IngestSchedulerModule` at 11:00, for the chains without a freshness
  probe): `archiver.py` -> `seed_stores.py` ->
  `parse.py` for today (links each price row to its silver row) ->
  `new_listings.py`: listings without silver, at chains that already have
  silver, seen that day or up to `SEEN_DAYS` (3) before it (Tinex's list
  mostly lands after the night's run for its day) and first seen in the last
  `WINDOW_DAYS` (7), get silver (`build_silver_products.run(since=, first_seen_since=)`,
  newest first in one pass over all chains, dm's `min_days` pass after;
  it links their prices) and English names, and a report in
  `data/logs/new_products_<date>.md` (what came in, what needs a person).
  It runs on `gemini-3.5-flash-lite` (500 free requests a day, ~2,000
  listings); on a daily 429 it stops silver and the import carries on, and
  the window gives a missed listing six more days. Older listings without
  silver are backlog for a run of their own: before the window, 3,388 of
  Vero's 3,480 listings in the step on 2026-11-06 were from 09-28..11-02
  and spent the morning's quota ahead of the day's new products. Don't
  plan other silver runs on that model.
  Next morning's gold job matches them. Price imports are paused until gold
  is done; quality check `p31` counts listings still waiting for silver.
  **Known backlog (left for the re-ingest):** ~2,965 listings have prices but
  no silver; Vero/Ramstore have no parsed days between 2026-09-01 and 09-28,
  so a month of additions shows up on 09-28. When re-ingest fills that gap,
  build silver once over the whole range, not day by day (each day would
  re-count the same listings as new).
- **Freshness polling** (`poll_daily.py`, every 30 min 06:00-21:30 from the same API
  scheduler; spec in `docs/chain-freshness.md`): `freshness.py` probes the chains
  that print an update time (KAM, Ramstore, Vero, Montenegro, Zur, Dim,
  Spar); a chain whose stamp is from today and not yet ingested is
  archived, reseeded and parsed on its own, and the stamp is kept in
  `data/logs/poll_state_<date>.json` (a re-run skips it in ~2 s). Spar
  republishes during the day, so it is ingested once a day (`ONCE_A_DAY`).
  KAM prints its stamp per store and one store's list can stick (store 73
  stayed at 11-04 for days), so `probe_kam` reads three stores across the
  roster and takes the middle stamp (`median_stamp`).
  A fixed time can't suit them all: a 00:30 run stored the previous day's
  KAM and Montenegro lists, and Spar updated at 11:18. From 16:00
  (`DEADLINE_HOUR`) a probed chain not yet ingested today is taken as
  published (stale stamp or none), so a stuck stamp can't cost a day.
  `run_daily.py` skips the probed chains (`--all` takes every chain).
  proverkanaceni.mk (Viola, Stokomak, Zito, Amaro) prints no real update time (its
  "последно ажурирање" stamp is the render time), so they stay at 11:00.
  **Trial to 2026-11-16**: `freshness_trial.py fetch` at 10:05 (biggest store
  per chain) and `compare` after `run_daily.py`, verdicts in
  `data/logs/freshness_trial.md`; if 10:05 always matches 11:00, start those
  three earlier and remove the trial (script + the API's 10:05 cron).
- **RS daily** (`run_rs_daily.py`, 11:15): `rs_fetch.py` -> `parse_rs.py`.
  Off since 2026-11-06 (MK only for now); `INGEST_RS_ENABLED=true` in
  `services/api`'s `.env` turns it back on.
- **HR**: `hr_fetch.py` + `parse_hr.py`, run by hand (see HR below).
- **Gold nightly** (`run_gold_daily.sh`, the ingest worker at 00:30 for
  `SMETKA_DAY`, the day before; default today when run by hand): silver
  for that day's new listings (`new_listings.py`), gold `sync`, then `multi-chain-merge` only
  if sync finished, then `split_gold_variants.py`
  and `split_bad_gold_groups.py`, a gold-brand sync from members,
  `fill-english`, `fix_name_sizes.py --apply` (the stored size appended to
  gold names that print none, never "1 count" or loose 1 kg; spirits' ages
  written "N Години" / "N Year Old" on gold and silver; each apply logs a
  `_revert.json` in `data/logs/`),
  `flag_gold_sizes.py --apply` (gold names that state a different size
  than the size columns -> `gold_size_reviews`, the `/admin/to-review`
  Sizes tab; a reading is `suggested` only when the readings share a unit
  and it alone is near the category's typical price per kg/l/piece; rows
  you settled stay settled until the gold size or name changes),
  `release_gold.py`, `chain_stats.py`, `price_history.py` and `fetch_flyers.py` (the web home
  page, below), `quality_checks.py`, a snapshot (last 3 kept) and its encrypted off-site copy (`offsite_backup.py`, private R2 bucket, deploy/README.md). Logs to
  `data/logs/gold_daily_<day>.log` (the price day); check that log, not a session.
- **Run log**: `run_log.py` writes what each run did for the admin Runs
  page: `ingest_run_chains` (poll's probe, `archiver.py`'s archive and
  `parse.py`'s parse, per chain, as they happen), `silver_runs`
  (`new_listings.py`) and `gold_runs` (`run_gold_daily.sh`). The scheduler
  opens and closes ingest/gold runs and passes `SMETKA_INGEST_RUN_ID` /
  `SMETKA_GOLD_RUN_ID`; `new_listings.py` sets `SMETKA_SILVER_RUN_ID` for
  its silver step; `build_silver_products.py` and `build_gold_products.py`
  run by hand open a `manual` run of their own (`run_log.manual_run`).
  Writes are best-effort: a failed one prints a warning and the run goes on.
  While a chain downloads, `archiver.StoreProgress` saves each store's
  `[done, total, failed]` pages to `ingest_run_chains.archive_progress`
  (migration 0085) at most every 15 s; the store is read from the target
  label's `store=<external_id>` (`label_store()`), so labels without one
  (index pages, dm's text files) aren't counted. Kipper's labels carry post
  ids, not our external ids, so its stores show by number in the admin.
- **Run ids on records** (migration 0051): `db.connect()` puts those ids in
  session settings (only ids whose run exists), and triggers copy them onto
  new `silver_products.silver_run_id`, `gold_products.gold_run_id` and
  links' `gold_run_id`; a link a merge or split re-points gets
  `moved_by_gold_run_id`. `price_store.py`'s insert gives a new listing
  `raw_products.ingest_run_id`. `promote_silver_staging.py` and the API's
  admin edits write no run id.
- **parse.py isolates chains**: a chain whose parse throws is rolled back,
  the others go on, and `run()` exits non-zero at the end naming it.
  poll_daily then leaves that chain un-done so the next poll retries it.
  A single store file that isn't a price list at all (an empty body or an
  error page where JSON was expected) makes its parser raise
  `parsers.UnreadableStoreFile`: that store is skipped for the day and not
  counted as read (its spans carry on instead of ending), and the chain
  parses on; only when every store file is unreadable does the chain fail.
  Kipper raises it (one bad answer failed its whole day on 2026-12-16).
- **Silver**: new listings get silver at the end of each MK ingest
  (`new_listings.py`, above). Bulk silver for a whole chain is by hand
  (`silver-for-chain` skill); it spends LLM quota.

## Archiving and parsing

`archiver.py` fetches; it never parses. Raw files go to
`ARCHIVE_ROOT/blobs/<sha256>`, and `manifests/{date}.json` lists what was
fetched that day.

- **Days older than a week are packed** (`pack_archive.py`, last step of
  `run_gold_daily.sh`, at most 45 minutes a night) into
  `packs/<day>/<chain>.tar.zst`, 3-8% of the raw size (dm images and Zegin/KAM PDFs barely shrink); a pack never changes
  once written and `packs/index.sqlite` says where each file is (`--reindex`
  rebuilds it). Read an archived file only with
  `pack_archive.read_blob(sha)` / `parse.load_blob`, never by its `blobs/`
  path: the raw file may be gone. Packing deletes nothing; `--remove-raw`
  does, after reading each pack again, and runs only when the user asks.

- **Adapters only discover.** `adapters/base.py` is the contract:
  `discover(client) -> list[Target]`, where a target is `(label, url)` for a
  GET or `(label, url, post_data)` for a POST (Kipper and the `ceni.zur.mk`
  platform only answer POSTs). Fetching, retries and storage live in
  `archiver.py`; parsing lives in `parsers/<chain>.py`. Register a new chain
  in `archiver.CHAINS` and `parse.PARSERS`.
- **Compute page counts, don't probe.** A `discover()` that fetches every
  page to find the last one ran for an hour on Stokomak; reading "showing X
  of Y" from page 1 took 27 seconds. Probing is fine only where it's cheap
  (Vero answers HEAD and 404s past the end).
- **Chains fetch concurrently**, one thread and one `httpx.Client` each.
  Within a chain, `WORKERS[chain]` threads fetch in parallel (default 1),
  each keeping `DELAY` (1 s) between its own requests: Spar 4 (~2.7 h ->
  ~40 min), 2 for Zito/Stokomak/Viola/Amaro (one proverkanaceni.mk server) and
  Dim/Zur (one ceni.zur.mk server), Vero and Kipper. A 429/503 pauses all
  of a chain's workers (`Retry-After`, else 5/10/20/40 s). File order in
  the manifest is kept: the parser's "last occurrence wins" relies on it.
  Only the main thread prints.
- **Manifest writes merge under an `fcntl` lock**: each run keeps only its
  own chains in memory and re-reads the manifest just before writing, so
  scoped runs (`archiver.py vero kam`) can overlap safely. `archiver.TODAY`
  is fixed at process start, so two separate runs either side of midnight
  write two manifest files; that's expected.
- **The archiver exits non-zero** (after writing the manifest) if any chain
  returns zero files.
- `parse.py` takes a date range and an optional `CHAINS=a,b` env filter. It
  bulk-loads through a temp table with `COPY`, then one upsert on
  `(store_id, raw_string, observed_on)`. It **commits after each chain/day**
  so a long run is visible and survives a crash. KAM's pdfplumber pass makes
  a full day CPU-bound (~15 min). The upsert also sets `silver_product_id`
  from silver's `(chain, raw_string)`; silver builds link only the days that
  exist when a row is built.
- **Price storage** (`docs/price-storage.md`): `raw_products` (one row per
  listing, holds the silver link), `prices` (one row per distinct price of
  a listing), `price_stores` (one row per unchanged period of a price at a
  store, keyed by `stores.store_no`) and `store_days` (each parsed store
  file). `parse.py` writes them with `price_store.write_chain_day`, one call
  per chain-day: it replaces that day for the stores given, so never split
  a store's rows across calls. Re-parsing a day that already exists takes
  the rebuild path and is several times slower than a new day. A listing missing from a store's file ends
  its span (user decision). Daily rows in the old shape: the view
  `price_observations_v`. The old `price_observations` table was dropped
  2026-11-06 (migration 0050; the last snapshot with it is in
  `data/db-snapshots/keep/`). `check_price_store.py` (read-only) checks the
  tables against the archive: coverage, sampled stores re-parsed vs the
  view, overlapping spans, growth, a rolled-back re-write. Run it after the
  day's ingest has finished, or files fetched after the parse will differ.
- **Availability**: rows a chain marks unavailable are dropped, except
  Vero's: Vero marks products "Не" that its stores sell (Gala at Веро 9,
  2026-11-03), so `parsers/vero.py` keeps them with `in_stock = false`.
  Never read Vero's `in_stock = false` as "not sold".
- **`stores.excluded_from_comparison`** (migration 0048): Vero's three
  Џамбо stores (toys, decor, household). Still archived and parsed, but
  left out of store rankings (`category_counts.py`) and of silver: a
  listing only ever seen at excluded stores gets none
  (`price_store.SOLD_AT_COMPARED_STORE`, also used by p31).
- `ALTER TABLE stores` waits behind long readers (a parse) and meanwhile
  blocks every query on `stores`: run migrations on it while no ingest runs.
- `seed_stores.run(chains)` seeds the given chains (all by default); a
  chain whose store list fails is reported and keeps its stores.
- Prices need a known store: a store missing from `stores`
  is skipped with a warning. That's why **`seed_stores.py` runs every day
  before `parse.py`**: it picks up stores a chain opened today. It upserts
  on `chains.slug` and `stores.(chain_id, external_id)` and never deletes a
  store (history references it; a closed store just stops getting rows).
  Adapters expose `list_stores()`/`list_shops()` for it, separate from
  `discover()`.
- **Check each chain's number format live.** Most MK chains use a decimal
  comma; `ceni.zur.mk` uses a thousands comma ("2,900.00"); OCR'd dm.mk reads
  thousands commas as periods; KAM prints "1.199ден." for 1199. The table in
  `tests/test_number_parsing.py` holds the real examples; add to it.
- **KAM backfill** (from 2025-04-18) isn't done. KAM's dated PDF path is
  fetchable for any date, so call `kam.discover(client)` once for today's
  store ids and reuse them with `for_date=...`. Drive it through
  `archiver.store_blob` so dedup applies.

### Chains

How each chain writes its texts (short-dated, class, reduced, supplier
codes, old fonts, cut-off lengths): `docs/chain-listing-texts.md`. Read it
before adding a matching, naming or price rule. Refresh it monthly with
`uv run python chain_text_report.py --days 30` (reads only).

No two chains share code unless they share a platform. Verify a new chain
live before assuming it matches anything here.

| Chain | Source | Notes |
|---|---|---|
| `vero` | static HTML pages per store | Store list from `index.html`, walk pages until 404. Includes 3 "Џамбо" stores. No coordinates. |
| `kam` | dated PDF per store | Store roster and file paths from `POST kam.com.mk/ShopsWeb/LoadShopList` (has city and coordinates). pdfplumber tables. PDFs list in-stock items only (no "Не" rows): a product missing from a KAM day doesn't mean KAM stopped selling it, and the archive has gaps in September. |
| `ramstore` | one big HTML page per store | Roster from `/marketet/`. A page can hold 16k+ rows. |
| `kipper` | WordPress admin-ajax (POST) | Roster from paginated `/marketet/{n}/`; post ids come from the listing cards. Keep paginating past the apparent end (150 looked final; 164 is real). No addresses. |
| `stokomak`, `zito`, `viola`, `amaro` | `*.proverkanaceni.mk` | One vendor; `zito`/`viola`/`amaro` reuse `stokomak`'s `list_stores()`/`discover()`/`parse()` via a `base` param. 100 items/page, page count from page 1. Amaro: 8 Skopje stores, http only (https doesn't connect), names in Cyrillic. Its web shop is read apart (`online_shops.py`, below). |
| `tinex` | `ceni.tinex.mk` (proverkanaceni.mk software on Tinex's own host) | Same GET, table and page-count text as Stokomak; the parser is Stokomak's. Every store with a price list is archived (user, 2026-11-30; it was 7 Skopje stores while the server took ~0.6 s a row): 37 stores, "Конто ..." accounting units with lists of their own included, empty entries and the reserve left out, addresses from tinex.com.mk/marketi where listed (the price site has none). Pages are capped at 100 rows (~2.5 s each on 2026-11-30); the run is ~2,000 pages (~198k rows), ~12.5 h at 20 s a request, and `discover()` paces its own first-page requests 20 s apart too (18 quick requests got 403s). It also rate-limits with a temporary 403 (the first run, one request at a time, lost pages 20-40 and 56-77 of 84), so: one worker, `archiver.DELAYS` 20 s, a 300 s timeout (`TIMEOUTS`), and `THROTTLE_403` backs off 60/120/240/480 s on a 403 instead of failing the page. Prices have no thousands separator ("1799 ден."). Released to gold 2026-11-25 (user), after its silver was checked. |
| `zurmarket`, `dim` | `ceni.zur.mk` admin-ajax (POST) | admin-ajax is always at the site root; each chain has its own `action` string (read it from the embed page, don't guess). Its "Промоција" label is on every row, so `is_promo` = `price < regular_price`. No `promo_start`. Thousands comma. No category data. Names are typed in the old Macedonian keyboard setting (`` ` ``=Ж, `]`/`}`=Ќ, `|`/`\`=Ѓ, `£`=Ч, stray `?`/`!`); `clean_name()` maps them back. |
| `spar` | JSON API `api.prod.spar.mk` | Separate from Dim despite spar.mk redirecting to dim.mk. `per_page=500` max. Names are YUSCII (`^ORAPI MA[KI` = ЧОРАПИ МАШКИ), decoded in `parsers/spar.py`. Its category field is junk. Availability filtered client-side. |
| `zegin` (pharmacy) | per-branch PDFs on a Drupal site | Two listing pages cover all 78 branches; the filename gives `external_id` and name. Header rows only on some pages; dates `dd/mm/yyyy`; some promos print start after end (kept as printed). The name column is cut at ~18 characters and isn't unique ("DR.THEISS LACALUT" covered 36 products), so `raw_string` is the description column; text is Latin with YUSCII stand-ins (`^`=Č, `~`=č, `[`=Š, `@`=Ž). Medicines go to the department Здравје. |
| `eurofarm` (pharmacy) | online-store JSON API `e-eurofarmapteka.mk` | No per-branch disclosure exists; captured as one synthetic "online" store (user decision). POST form field `data` holding a JSON string; `limit` capped at 100. Promo only when `0 < acena < cena`; the flags are unreliable. |
| `dm_mk` (drugstore) | Publitas image flipbook + its page text | `spreads.json?version=&page=N` lists the page images, **80 pages a response** (decorative cosmetics has 147; pages 81+ went unarchived until 2026-11-08; past the end it answers 400). The same responses carry each page's PDF text, one table cell a line; the adapter archives them too (`text&category=X&part=N`). OCR (`pytesseract`, `mkd`, no LLM by user request) on the `at2400` image gives rows, prices and SKUs (read twice, kept when the two reads agree); `parsers/dm_text.py` then swaps in the exact name for the row's SKU (SKU and name columns line up on ~97% of pages) or the closest name line, and fills a missing SKU. `parse.py` hands it the day's text files (`parser.with_context`). Prices are OCR's, read twice (the page pass, then a digits-only pass over the price column, enlarged first and then with the blue table lines masked out: with them in, it read ~1 price a page and rows whose page-pass price was misread were dropped, 2026-11-10..15); of a product's copies, the page pass's printed price beats the column's. With the page text, `choose_price()` settles each row: the text's current-price cells pair with the SKUs by position when there are exactly as many (`PageText.price_by_sku`, ~83% of pages; on some the cells are out of row order with the count still equal, so it never wins alone); OCR and text agreeing is stored; disagreeing, the one equal to the listing's previous price (`parse.previous_prices()`) wins, else the text's when OCR's isn't printed on the page at all, else nothing that day; with no text price, OCR's only if printed and within 2.5x of the previous price. "Printed" means a whole-denar selling price: unit prices (always two decimals) don't count, since a misread "9" passed as Ariel's 915 because "9.00 ден." was a unit price on its page (2026-12-08). parse.py prints the day's counts per choice. `%` OCRs as `96`; availability is a fixed phrase, so every row counts as available. One synthetic national store. |
| `atanasovski` (butcher) | Google Sheet, fetched as its PDF export (`/export?format=pdf&gid=`) | The homepage's "Ценовник" button links to the sheet; `discover()` prefers a sheet link on `/` or `/ценовник/` over the "ЦЕНОВНИК" menu links to the `/ценовник/` HTML page (those come first, verified live). One synthetic "company" store. Thousands comma. Names are Latin-typed Macedonian with YUSCII punctuation stand-ins (Spar's table plus `]`/`}` = Ќ/ќ); W/Q/X left as typed. Blank availability = in stock. No category column. A non-PDF blob (sheet made private) is skipped with a warning. |
| `montenegro` | JSON API `ceni.montenegrofoods.mk` | `/api/oe` lists the 10 Gostivar stores (no coordinates); `/api/products?oe=<id>&limit=10000` gives a store in one request (`total` sets the page count; the largest store needs 2). Integer MKD prices, real Cyrillic, chain category in `opis`. Promo rows add `staraCena` (regular) and `akcijaOd`/`akcijaDo` (dd.mm.yyyy). `barkod` (~97% of rows; MK, RS, HR and EU GTINs) and `sifra` go to `price_observations.barcode`/`chain_sku`; code to name is 1:1. A store's list holds listings the chain-wide `/api/products` (no `oe`) doesn't. Also a distributor: its catalog site feeds `match_montenegro_images.py`. |
| `coslovemetics` (K-beauty) | WooCommerce Store API + legal `/cenovnik/` HTML | Archive-only (user, 2026-12-19): `chains.enabled = false` (off the site; ingest ignores the flag) and in `GOLD_HOLD_CHAINS`. One list for its 4 Skopje shops: prices on the synthetic store `all`, the shops `locator_only` from its contact page (`seed_locator_stores.py --chain coslovemetics`). Prices from `/wp-json/wc/store/v1/products` (`per_page` max 100, `orderby=id`; `X-WP-Total` with `per_page=1` counts only visible products, the header on bigger pages counts hidden ones too); amounts are strings in minor units (`currency_minor_unit` 0). `price` is the sale price while `on_sale`. `sku` is an EAN on ~85% of products. Names carry HTML entities (`&amp;`): unescape. ~90 empty drafts named "Производ" (no SKU, price 0) are skipped. The `/cenovnik/?cp=N` pages (SKU, name, regular and club price; the same 34 club-offer rows top every page) are archived as the legal record (label `cenovnik&page=N`, not parsed). The shop also lists Bebe Home baby gear (same owner). |
| `reptil` | WooCommerce Store API `marketonline.mk/wp-json/wc/store/v1/products` | **Not registered yet**: its price-list page forbids downloading and using the prices without consent, so the user decides first (then `archiver.CHAINS`, `parse.PARSERS`, `seed_stores.py`). No per-store lists: all 31 locations (29 markets, 2 kitchens) link to the online shop, so one synthetic "online" store. 100 products a page, total in the `X-WP-Total` header (5,907, ~14 s a page). Prices in minor units ("76900" = 769). No promotion dates; `sku` is the shop's code, not a barcode. In `GOLD_HOLD_CHAINS`. |

## Home page data (`chain_stats.py`, `fetch_flyers.py`)

- `chain_stats.py [--day]` writes `chain_department_stats` per chain,
  department and day: products, promos, biggest discount, and a price index
  on identical released gold products (chain median / cross-chain median,
  averaged; products whose chains are over 3x apart left out; NULL under 30
  compared). Only `legacy`/`checked` silver at compared stores. KAM and
  Stokomak list few, mostly cheap basics, so they win "cheapest" often;
  the index compares the same products, so that's what their shelves say,
  but read it with the compared count.
- It first writes the day's `unconfirmed_prices` (migration 0065): a
  chain's non-promotion price at most 75% of the other chains' median (2+
  of them) and listed at under 60% of the chain's stores that had it in the
  last 30 days, i.e. leftover stock or a stale entry (Stokomak's Skopsko 1.35 l
  at 73 at 4 of 10 stores against 105). They're left out of the index; the
  API keeps them off deals, highlights and "cheapest" and shows them last
  with the store counts. About 165 a day (2026-11-21), mostly Montenegro,
  Dim, Zito, Zurmarket and Stokomak.
- In the same transaction it writes the day's `gold_chain_prices`
  (migration 0080): each chain's median price per gold product over its
  stores, the median regular price of its live promotions, whether the
  row is second-class produce (on Fruit & Vegetables only) or short-dated
  stock (any department; `raw_products.short_dated`, set by the 0117 trigger
  from "(КРАТОК РОК)", Zegin's leading "ROK" or Tinex's trailing "РОК" (0120), with the `best_before` month
  while it isn't over; kept out of `unconfirmed_prices` and the price index;
  such listings belong in the normal gold product) or reduced stock
  (`raw_products.reduced`, the 0118 trigger: Zito's trailing "-50%", Spar's
  "-30%" and "30% POPUST" (0120), Tinex's "50% НАМАЛУВАЊЕ", Stokomak's leading "акција" (0119); same treatment) and how many of
  the chain's stores list it (`stores`, migration 0081), plus
  `chain_day_stores`: each chain's stores with any price list that day (the
  site's "at 23 of 40 stores"; dm and Eurofarm have one national list, 1).
  Migration 0082 adds `price_low` / `price_high` (10th and 90th percentile
  of the store prices, computed in the median's sort: the site's spread
  bars) and `grade`, the listings' produce grade when they agree
  (`raw_products.produce_grade`, Fruit & Vegetables only). The site's
  product, deal and chain pages read only this table, never `price_stores`
  (9M+ rows: per request that took 20-30 s and timed out on the NAS while an
  ingest ran), so its rules must stay the API's: silver legacy/checked,
  compared stores, price > 0.2. The table is analysed after each fill
  (without fresh statistics the API's window queries ran for minutes) and
  keeps a week. A relink, silver check or gold category change shows on the
  site after the next fill; `chain_stats.py --prices-only [--day]` refills
  only this table (about a minute).
- **A chain not parsed yet keeps its earlier prices**: a chain with no
  rows of its own on the day (Tinex's ~12 h download, a chain still
  downloading at the 17:00 fallback, a failed parse) gets its latest
  earlier day's `gold_chain_prices`, `chain_day_stores`,
  `unconfirmed_prices` and `chain_department_stats` copied to the day
  (`carry_forward`, from at most `CARRY_DAYS` = 3 days back; enabled chains
  only; a carried day is carried again, so a list that stays down keeps its
  last prices, which the site dates once they are over 3 days old),
  so the site never shows it priceless. The next refresh after its list
  lands replaces them (`tests/test_chain_stats_carry.py`).
- **`discount_check.py`** (run inside `chain_stats.py`, ~30 s) sets every
  promotion against the ordinary price the same stores charged for the same
  listing in the 30 days before it. Where the old price a shop names wasn't
  really charged, `gold_chain_prices.regular` becomes the usual price (null
  when the promotion is no cheaper) and `claimed_regular`, `usual`,
  `usual_until` keep the rest. Left out: dm (doesn't mark its sales
  reliably), fresh produce, short-dated/reduced stock, and an old price the
  shop did charge for 15+ of the last 120 days. Run it alone for a
  read-only list.
- **`price_history.py`** (nightly, after `chain_stats.py`) keeps
  `gold_price_history` (migration 0131): each chain's median per gold product
  as runs of days at one price, for the site's "lowest / highest in N months".
  A product that is new there, or whose listings joined or left it since its
  last fill (`gold_price_history_fills` against `created_at` / `moved_at`), is
  rebuilt from `price_stores`; the kept `gold_chain_prices` days are added to
  the rest, so up to a week of failed nights heals itself. Its rules must stay
  `chain_stats.py`'s. `--all` is the first fill (~80k products, ~12 minutes)
  and carries on where it stopped; delete a product's fill row to rebuild it.
- `fetch_flyers.py [chain...]` archives every current flyer each hero chain
  lists into `chain_flyers` (`position` = the page's order, 0 = main) and
  R2: `flyers/<chain>/<hash>.pdf` plus a page-1 `-cover.webp`
  (`image_store.store_flyer_file`; the row holds the img.smetka.mk URLs,
  and the site shows the PDF in its own viewer). A chain's PDF is copied
  as is; a flipbook whose page images are public becomes a PDF of them
  (`pages_to_pdf`, pages at most 2200 px): KAM's issuu pages
  (`image.isu.pub/<doc>/jpg/page_N.jpg`, walked until a 403) and Zito's
  Real3D page list. Ramstore reads every promotion its /akcii/ page lists
  (its post cards): the catalog's post carries the PDF itself (dflip
  `"source"`; fliphtml5 only mirrors it and encrypts its page list, so we
  don't use it), image posts (Аларм / Каса акција, Свеж свет) become a
  PDF of their images, dates from the post title.
  A PDF holding JPEG 2000 or JBIG2 images (Ramstore's catalog, Stokomak)
  is redrawn as JPEG pages (`light_pdf`, pypdfium2): pdf.js decodes those
  codecs in slow wasm and 60 such pages froze the browser. The R2 file is
  named by the hash of what's uploaded, the row by the chain's file.
  Covers of PDFs without one are drawn with pypdfium2 (the NAS image has
  no poppler: `pdftoppm` failed Vero and Stokomak every night from
  2026-12-01 until this changed). A flipbook row is keyed by its cover's
  hash, as before R2; a flyer already on R2 isn't sent again. Expired ones
  are skipped. One finder per chain, checked live 2026-12-17: Vero (dflip
  `source=` on /letoci/), Stokomak (`pdfUrl` on /letok/; first only: the
  page keeps last week's PDF up and the PDFs carry no dates), Spar (the
  flyer JSON in spar.mk/catalog: the national catalog first, then town
  catalogs; the same name can be listed twice with different files, first
  wins), KAM (issuu embed on letok.nspx -> og:image and the issuu doc id),
  Ramstore (the post cards on /akcii/), Zito (Real3D
  links on the homepage, "флаер" first; links with dd-mm-dd-mm dates only
  while they cover today, old club offers stay linked for months). A
  finder that finds nothing fails that chain only and the script exits 1.
  A flyer no longer valid loses its files (user rule, `retire()`): once
  its `valid_to` has passed, or its chain's latest successful fetch
  didn't list it (replaced), its PDF and cover are deleted from R2 and the
  row's URLs cleared (the row stays; the API skips a flyer with neither
  URL). Pre-R2 files under
  `data/uploads/flyers/` are deleted the same way, and `sweep_disk()`
  empties that folder once no row points into it (the NAS's copy goes on
  its first run with this code).

- `online_shops.py [chain...] [--dry-run]`: what the chains' web shops charge
  today -> `online_prices` (migration 0128), for the "Order online" lines on
  the product page. Never part of store prices, "cheapest", the market price
  or a shopping plan. Runs once a day after the price refresh, log
  `online_shops.log`. Readers: Amaro (WooCommerce), Viola (`/api/products`),
  Zegin (294 list pages) and Ramstore (`Catalog/OBAjaxFilterProducts`, 100 a
  page, up to 45 s each; prices of its default zone, Skopje Centar) and
  Eurofarm (the feed we archive, read again for product links). Only
  products that are one of the chain's own listings: by equal name (Ramstore,
  Viola, Eurofarm) or the hand-checked `data/<chain>_shop_matches.tsv` (Amaro, Zegin;
  add rows there for new products). More than 2x from the store price is left
  out and printed. A failed or half-empty run keeps the old rows; the API
  hides them after 3 days. `online_shops` holds each shop's link and delivery
  terms (minimum order included; set by migration, checked by hand). Eurofarm's
  shop is also its price list, so it shows in both places (user). Not used: Zito's bigshop.mk (closed for
  maintenance 2026-12-26, though its feed still answers), KAM (no ordering),
  Kipper (prices all 0), Stokomak (no shop).

**Store locations** (on demand only, user decision 2026-11-24: never in a cron job or the ingest worker): the web chain page's map.
`stores.geocode_source` says where a pin came from (migration 0070):
`feed` (KAM's roster), `nominatim`, `osm`, `google`, `site` (the chain's
own store pages, `site_store_pins.py`) or `manual` (a person, on the
admin's chain page). A `manual` pin and its street are kept by
`seed_stores.py`'s daily upsert (even against feed coordinates), and
`site_store_pins.py` / `google_store_locations.py` skip it
(`tests/test_seed_stores.py`).
- `geocode_stores.py` (dry run, `--apply`, `--chain`): stores without `lat`
  through OSM's Nominatim (1 request a second, generic User-Agent with no
  contact, answers cached in `data/cache/geocode/`, log
  `data/logs/geocode_stores_<ts>.json`). Most chains publish labels, not
  addresses ("Киппер 049, Охрид", Stokomak's "КАРПОШ 2"), so a store tries
  a street query (only where the address differs from the name; outside
  Skopje always with its town, and the hit must name that town:
  `in_town()`, after a bare street put Ramstore Тетово in Skopje), then the
  cleaned label, then its town. `geocode_confidence`: 0.9 a street, 0.6 a
  neighbourhood or village, 0.3 a town; the web marks anything under 0.9
  approximate. Run it after seeding a new chain's stores.
- `geocode_stores.py --towns`: stores whose chain gives no real town (empty,
  the label again, or Kipper's Latin "Strumicë"; `store_towns.real_city()`)
  get one from the label ("95 Кавадарци 2") or a reverse lookup of the pin
  (`store_towns.town_in()`, Cyrillic). The geocoders fill it on a hit too.
- `stores.town` (migration 0079) is what the web chain page groups by: one
  of `store_towns.TOWNS` or null, never the chain's raw `city`. Skopje
  municipalities and suburbs are Скопје, villages their town
  (`TOWN_ALIASES`), Kipper's "Скопје - Чаир" the part before the dash.
  `set_store_towns.py` (dry run, `--apply`) fills only empty ones; the store
  upserts call it per chain, so new stores get one, and nothing overwrites a
  set town (fix a wrong one by hand). `google_store_locations.py --apply`
  also stamps `business_status` (Google's OPERATIONAL / CLOSED_*) and fills
  an empty town; the chain page hides CLOSED_PERMANENTLY stores.
- A geocoder can match a street named after a town ("ул. Битола",
  "Дебар Маало") or a same-name village elsewhere (Kipper "Гостивар -
  Градец" landed at Градец by Kriva Palanka): check pins far from their
  `town` after a geocoding run.
- `google_store_locations.py` (dry run, `--apply`, `--chain`): run only
  when asked, never scheduled. Its pins (`geocode_source = 'google'`) stay,
  public site included (user decision 2026-11-25; Google's terms allow
  Places coordinates only on a Google map, and the site uses
  OpenFreeMap). One Places text search per store,
  cached in `data/cache/google_places/`; a result counts only when it is
  unambiguous (Kipper/Zito store number in the place name, street and
  number, a label word, or the only store in the area); one place claimed
  by stores at different addresses goes to review
  (`data/logs/google_store_review_<ts>.tsv`). The key's daily cap is small
  (~100 searches): it stops on a 429 and a rerun continues from the cache.
  Places picked by hand from that review are written at confidence 0.9
  (the site treats anything lower as approximate: no map pin, no
  distance); 4 hand picks that share a pin with a store at another address
  stay at 0.85 until checked (Ramstore Север, Охрид Експрес, Тетово 3, Spar
  M.1 Штип).
- `store_hours.py --chain X` (dry run, `--apply`, `--no-google`): opening
  hours into `store_opening_hours` (migration 0100), the chain's own
  (`site`, a reader per chain in `SITE_SOURCES`: KAM's roster
  WorkingHours = Mon-Sat, SundayWorkingHours = Sunday; Ramstore's store
  pages; Zegin's two pharmacy pages, "07:00 - 07:00" = round the clock; dm's
  store service. Spar's site has the field, empty) beside Google's
  (`regularOpeningHours`: Place Details for stores with a place id, else
  google_store_locations' search and matching; cached in
  `data/cache/google_places_hours/`, a pricier Places field, so ask before
  a chain's first run; searches and details each have a small daily quota,
  a rerun continues from the cache). A store with a price list in the last 7
  days is never set CLOSED_PERMANENTLY from Google; a place that is a machine
  in the store, or claimed by two of our stores, is held (`hold_doubtful`) (two Tinex stores,
  2026-12-28). Report `data/logs/store_hours_<chain>_<ts>.md`:
  agree / differ (which days) / one source. A person's week (`manual`, from
  the admin) wins on the site, day by day: a day one source doesn't name
  comes from the next (Ramstore names no Sunday on 29 stores; Google's
  fills it), and "differ" compares only days both name. Done: KAM
  (2026-12-10: 65 agree, 3 differ, 17 Google ambiguous), Ramstore
  (2026-12-11: 25 agree, 7 differ, 4 ambiguous; Вардар and Хоме 2 look
  swapped between the chain and Google). `stores.business_status_manual` = a person set the
  status on the admin chain page; this script and
  `google_store_locations.py` leave such a status alone.
- `site_store_pins.py --chain kipper|spar|zegin|zito` (dry run, `--apply`):
  pins and street addresses from a chain's own site, on demand only.
  - Kipper: each kipper.mk store page has Град/Адреса/Општина and a Google
    Maps link whose `!3d..!4d..` is the shop's place (the `@lat,lng` is
    only the map view). ~7 s a page, so a first run takes ~20 min.
  - Spar: spar.mk/markets has every store's pin in its Next.js payload
    (`store_number`, no street), matched on our names' "M.<n>".
  - Zito: zito.com.mk/marketi embeds a Google My Maps map; its KML export
    gives store code, street and locality but no pins, so it fills only
    `address`, where the locality is the store's town (the list is partly
    stale). Then `google_store_locations.py --chain zito` finds the pins
    by street.
  - Zegin: zegin.com.mk's two pharmacy pages give each pharmacy's address
    and a goo.gl/maps link; the block's price-list PDF number is our
    `external_id`. The short link redirects (no API call) to the place's
    `!3d!4d` pin; redirects are cached as `.url` files.
  - Not usable: Stokomak's site has a 5-store demo list (placeholder
    phones); Viola's (viola.mk/apteki.html) has streets only, written into
    `address` by hand, then the Google lookup; Zurmarket has no locator.
  - Rules: confidence 0.95, `geocode_source = 'site'`; feed pins kept; a
    pin shared by two stores, outside MK, far from the town's other exact
    pins, or over 300 m from a Google pin goes to
    `data/logs/site_store_review_<chain>_<ts>.tsv`. Checked by hand
    2026-11-29: Kipper's was right every time (Google had Kipper 137
    Пробиштип in Kočani), Spar's at Дабиле; Spar M.2/M.69 differ from
    Google by one identical longitude shift, so they stayed Google's.
  - Dim (by hand, 2026-11-29): dim.mk/lokacii-na-dim lists "ДИМ Маркет N"
    with neighbourhood and street, and its My Maps KML pins "ДИМ N"; our
    Dim stores are named by neighbourhood, so 13 were paired by hand
    (ХРОМ = ДИМ 4, Google's "ДИМ Маркет - Хром"). Not paired: the two
    Ѓорче Петров, the two Кисела Вода, Карпош 3, the five Kumanovo stores
    and Маркет 46-48.
  - Pages cached in `data/cache/site_stores/`.
- `seed_locator_stores.py` (dry run, `--apply`, `--osm-file`): branches of
  the chains priced nationally, as `locator_only` stores (migration 0071):
  dm from its store sitemap (no coordinates; geocode after), Eurofarm from
  OSM pharmacies (Overpass, or a saved export when the mirrors time out).
  They never get prices (those stay on the synthetic store, which the
  chain page then hides); receipts can match their addresses.
- `seed_stores.py`'s daily upsert keeps found coordinates, their source, a
  filled-in town and a filled-in street when the feed has none (a feed
  address that is empty or repeats the name never replaces a real one;
  `tests/test_seed_stores.py`). `google_store_locations.py` skips `feed`,
  `google` and `site` pins.
The map credits © OpenStreetMap contributors (ODbL).

## RS (Serbia) and HR (Croatia)

Separate tables (`rs_price_observations`, `hr_price_observations`), no FK
to MK data, by design.

- **RS**: `rs_fetch.py` pulls every known org from data.gov.rs (conditional
  GET skips unchanged files); `parse_rs.py` streams each gzip file (loading
  one whole was 7 GB of RAM). Files are UTF-16 with a BOM: decode with the
  generic `"utf-16"` codec, which strips the BOM. Period decimals. No
  per-store data (trader + price-list tier only). Barcodes on every row.
  Each file is a weekly time series; only the latest week is kept per
  identity, so the published history is discarded (an easy future win).
  The identity index is `(trader, coalesce(trader_format,''),
  coalesce(barcode,''), observed_on)`; the `coalesce` matters because two
  NULLs never collide in a unique index. Orgs with non-conforming headers
  are skipped by `_REQUIRED_HEADERS`.
- **HR**: Konzum (CSV per store, paged listing), Lidl HR (one ZIP per day,
  sometimes nested, cp1250 CSVs) and dm.hr (one national XLSX, cells carry a
  leading `'`, `'--` means no value, read by column position). Brand and
  barcode are on almost every row. Every comma in HR numbers is a decimal.
  Lidl "sort." rows repeat one sku+barcode, so `_dedupe()` keeps the last per
  identity. dm.hr's page is a client-side SPA, but its CMS serves the
  article with the price-list links (`hr_fetch.dm_discover()`, newest
  "cijenik-N"); `--dm-url` still overrides. HR isn't scheduled yet.

## LLM providers (`llm_match.py`)

`llm_match.py` is only shared provider plumbing now: `_PROVIDERS`
(`anthropic`, `gemini`, `openrouter`, `grok`, `groq`, `mistral`,
`nvidia`, `workers_ai`), `_post_with_retry`, `_estimate_max_tokens`, `_chunks`,
`PROVIDER_MODELS`. Every `call_*(prompt, system_prompt)` takes the caller's
own system prompt. Models are set per run with `LLM_MATCH_<PROVIDER>_MODEL`;
keys live in `.env` (ask before adding one).

- **Gemini** is the default workhorse. Each model has its own free daily
  quota on the same key; `gemini-3.1-flash-lite` is the reliable one (list
  models with `GET /v1beta/models` before guessing). `LLM_MATCH_GEMINI_FALLBACKS`
  (comma list) makes `call_gemini` move to the next model on a 503 or a spent
  daily quota instead of waiting; off unless set. `run_gold_daily.sh` sets
  it for multi-chain-merge only (`gemini-3.5-flash-lite`, silver's model,
  whose quota the merge then shares after the 11:00 import).
  `gemini-3.1-flash-lite-preview` shares 3.1-flash-lite's quota and
  `gemini-2.5-flash-lite` 404s, so neither is a fallback; non-lite flash
  models hang on 503s. The key goes in the
  `x-goog-api-key` header, never `?key=`: httpx prints the full URL in
  errors.
- **OpenRouter** free models come and go; the current default slug may be
  dead. One good call proves nothing: check `limit_source`/`provider_name`
  on a 429 (a shared upstream pool) and run a real sustained slice before
  trusting a model. OpenRouter can return a 429 inside an HTTP 200
  (`_embedded_error_code()` handles it).
- **Groq**: 200k tokens per day per model, and an 8k tokens-per-minute cap
  per request that returns 413 (never retry it). `_groq_max_tokens()` and
  `call_groq.stage_b_max_chars = 4000` keep requests under it. Weak at
  brands; ~70-75% on categories.
- **Workers AI** (`@cf/qwen/qwen3-30b-a3b-fp8`): 32k context is input plus
  output (`_workers_ai_max_tokens()`); a reasoning model; the allowance
  resets 24 h after use. **Don't use it for categories** (~half wrong in a
  spot check, food pushed into non-food).
- **NVIDIA** (`google/gemma-4-31b-it` on build.nvidia.com, free): the only
  backup that came close to Gemini on silver brands (~7% wrong vs Gemini's
  ~4%), but very slow: ~100 s per extract chunk, ~80 min for 90 silver rows
  with all three calls. The other NVIDIA models timed out or answered empty;
  SambaNova's key has no free credit; Cohere Command A and Groq Qwen 3.8
  got ~1 brand in 5 wrong.
- `_post_with_retry` retries 429 and 5xx, except a **per-day** 429 (the body
  says "per day" / `PerDay`: Gemini's free tier, Groq's TPD, OpenRouter's
  free-models-per-day), which raises `DailyQuotaExhausted` on the first one:
  no retry helps before the reset, and backing off on every chunk held a
  price import for hours. Catch-all `except Exception` blocks in a request
  loop must re-raise it (silver and stage-B classify do). Batch scripts stop
  a pass after a few consecutive failures (usually 5; gold `sync` after 2
  quota 429s) and are resumable.
- **A quiet exit isn't progress.** Some scripts print "0 classified" when
  every chunk failed. Check row counts in the database.
- `--dry-run` never calls a provider, so it can't prove a prompt reaches the
  model. Make one real call or a small `--like` run first.

## Categories (`categorize.py`)

- Two levels: `categories.parent_id` NULL is a main department (the curated
  `SEED_MAIN_CATEGORIES`, ~25), set is a subcategory. Add a department in
  code, never let a pass invent one. `name` is always Macedonian, `name_en`
  always English.
- **Comparison scope**: `OUT_OF_SCOPE_MAIN_CATEGORIES` lists the departments
  that stop at silver (clothing, office, toys, furniture/decor, kitchen &
  yard, automotive, "Other"). `out_of_scope_main_ids()` raises if one was
  renamed. An out-of-scope silver row gets the **department id itself** as
  `category_id` (not NULL, which every backfill would retry forever). Gold
  `sync`, `cross-chain-merge`, `multi-chain-merge`, `find_fuzzy_duplicates.py`
  and `backfill_silver_brands.py` skip out-of-scope rows. The image scripts
  don't yet. **Gold holds no out-of-scope product** (user rule): a listing
  moved out of scope after it reached gold has to leave gold too (unlink
  it; delete the gold product if it empties). Quality check g33 flags any.
- **`classify_products_two_stage()`** is the only classifier to use: stage A
  picks a department from the full list (labels shown as "Macedonian /
  English"), stage B picks a subcategory from that department only, packed
  into as few requests as fit `STAGE_B_MAX_CHARS`. Prompts use short local
  ids (`p0`, `d3`, `c12`), not UUIDs. Classify on `raw_string`, not
  `canonical_name`.
- `trim_existing()` (here and in `build_gold_products.py`) script-normalizes
  before fuzzy scoring (`_script_normalize`); a Latin "MAICA" scored 0
  against "Маица" before that. Any new fuzzy ranking of raw text against
  Cyrillic names needs the same. Known gap: in a mixed batch stage B can trim
  away the right subcategory (perfumes, deodorants); small `--chunk` sizes
  work around it.
- Fixing categories:
  - `backfill_silver_categories.py` fills NULL `category_id`.
  - `align_gold_categories.py`: gold products whose listings sit in
    different subcategories. Two models pick one of the listings' own
    categories; it writes only when both agree and don't overrule a clear
    majority, never a "Сет -" category for a plain product. The rest get a
    `gold_category_hints` row and wait in `/admin/to-review`. Dry run
    first; `--apply --plan <json>` writes a saved plan without model calls.
  - `move_products.py --to ... --name/--like` for hand corrections; it moves
    the linked gold product when all its members agree. Fixing silver alone
    leaves gold behind.
  - `category_cleanup/apply_category_cleanup.py <plan>` applies a
    hand-written plan of renames and merges in one transaction (snapshot
    first; pause anything writing `category_id`). A "delete" of a
    subcategory that still has `category_aliases` must be a merge.
  - Detectors that write `category_review_candidates`, never categories
    themselves. The review page was removed 2026-09-30, so the queue has no
    UI; the API (`/admin/category-candidates`) is kept so it can come back:
    `audit_categories.py` + `generate_category_suggestions.py`,
    `audit_category_words.py` (no model; head word decisive for a
    department), `second_opinion_categories.py` (re-asks Gemini about rows a
    weaker model classified, using `updated_by_model`). Reviewed pairs are
    never re-queued.

## Brands

- `brands` (`canonical_name` Cyrillic, `canonical_name_en` official Latin
  spelling), `brand_aliases` (raw text -> brand, a global cache),
  `manufacturers`. `resolve_brand_id()` matches either name and aliases,
  and creates new brands with both names.
- **The alias cache only stores spellings of the brand's own name.**
  `known_brand_id()` answers from the cache before any model call, with no
  product context, so a generic word cached as an alias ("ФЛИПС", "БОБ",
  "ВОДА") brands every later listing that contains it. `write_brand_alias()`
  goes through `brand_rules.is_cacheable_alias()`. When you fix a mis-branded
  group, delete the alias that caused it too, or the next run repeats it.
- `brand_rules.py`: product-level overrides for raw text that belongs to two
  brands ("МАКС" on food -> Max). After adding a rule, run
  `reapply_brand_rules.py` (dry run first). Match word starts (`(?<!\w)`) so
  "пита" doesn't fire inside "КАПИТАЛ". A None target means the alias text
  is a descriptor on those products (КРАНЧИ is a muesli line, "crunchy" on
  baklava): the row is stored `unbranded`, so the backfill doesn't retry it.
- `grower_names.py`: a grower's name on loose produce (Zito's "СВЕЖИ КРАСТАВИЦИ
  К.ПЕТКОВСКИ", "БАНАНА Б КАРАПЕТКОВСКИ") is no brand: `strip_grower()` takes it,
  the grade beside it and "СВЕЖ-" off the text silver and the gold guards read, so
  the listing joins the ordinary product. A new grower goes in `_GROWER`, in
  `produce_grade()` (0125) and in `data/blocked_brand_names.txt`.
- `data/blocked_brand_names.txt`: a model-proposed **new** brand on this list
  (or 1 character long) is treated as not a brand. Append whenever a review
  removes a junk brand. About half the new brands from any run are junk
  (codes, flavours, nouns, product lines of existing brands): review them.
- `data/distinct_brands.txt`: pairs that look alike to check b11 (Ед/Жед,
  Вики/Вици) but were checked and are different brands. Add a pair only
  after reading both brands' listings; a real duplicate gets merged instead.
- `rebuild_silver_names.py` on a row whose brand was removed drops the
  brand word and falls back to the raw text in capitals ("6x ЛЕБ ЗА
  ХАМБУРГЕР 50g"): leave those names alone.
- `silver_products.brand_status`: `matched` (brand set), `unbranded`
  (confirmed none; never re-asked), `undetermined` (not resolved yet).
- **A product line is the brand**; its maker is `manufacturer_id` (Activia
  -> Danone). The gold guard compares brand families,
  `coalesce(manufacturer_id, id)`, so set `manufacturer_id` on a new line
  brand. A generic descriptor ("ИНСТАНТ") isn't a line.
- **Store brands**: `brands.private_label_chain_id`, manufacturer left NULL.
  Only the chain's own statements count as evidence, never "sold at one
  chain only" (KAM's list: kam.com.mk/nasi-marki.nspx, names in a JSON blob
  in the HTML). A store brand stays at its chain: `sync` first clears it from
  other chains' listings (`drop_foreign_store_brands()`, since an alias like
  "VITA" also hits Spar's "JUNIOR VITA"), and gold never puts it beside
  another chain's listing (`_store_brand_conflict()`). Check `b14b`.
- **Judge a brand from its products, never its name alone.** Name-only
  checks flagged real brands (DET, Kotanyi) as junk; brands with a website or
  logo are never removed automatically (user rule). A whole brand flagged as
  inconsistent usually means a diverse maker, not a bug; a minority of odd
  rows is the pattern worth acting on.
- Tools (steps in the `brand-fix-pass` skill): `brand_fix_ops.py ops.json`,
  `brand_cleanup/apply_brand_cleanup.py <plan.json>` (a reviewed bulk plan),
  `dedupe_brands.py`, `audit_brands.py duplicates|validity|consistency`
  (flags only; `validity` appends to `data/flagged_invalid_brand_ids.txt`).
  Before moving rows by regex, compare the count with the reviewed list.
- Misspelled brand names: `audit_brand_names.py` (read-only) proposes
  official English spellings when two of the brand's website domain, the
  Croatian `hr_price_observations.brand` field and the translator's spelling
  agree (Feri -> Fairy), and Macedonian ones from the chains' listings. The
  Macedonian name is the brand's own name in Cyrillic, not the chains'
  spelling (user rule: keep Гарние, Швеппес), so read those against that;
  a maker's site (Bambi for Zlatni Pek) is not the brand's. Apply the
  reviewed list with `brand_fix_ops.py` and add the old spellings as aliases.
- Manufacturers: `find_brand_manufacturers.py` writes proposals only;
  about 1 in 10 differing brand/maker pairs was wrong, so review them, then
  `apply_brand_manufacturers.py`. Transliterate before normalizing names
  (ASCII folding erased Cyrillic).
- Web presence: `populate_brand_web_presence.py` (website via DuckDuckGo +
  product-grounded LLM check), `find_manufacturer_websites.py`,
  `backfill_brand_images_from_website.py` (logo from the brand's verified own
  site, vision-checked; the only logo source to trust),
  `generate_brand_descriptions.py`, `brand_logos.py`. A retailer's page
  about a brand is never its official site. DuckDuckGo blocks bursts (an
  HTTP 202 "anomaly" page, raised as `DdgBlocked`): space queries ~3 s. This
  machine's network also drops connections under ~40 parallel requests, so
  treat a ConnectError as inconclusive, not as a dead site.

## Silver (`build_silver_products.py`)

One row per `(chain, raw_string)`. Per chunk: an extract call
(`build_catalog._EXTRACT_SYSTEM_PROMPT`: brand, packaging, variant),
`normalize.parse_size()` for size/unit/pack count, a brand-resolve call
(shown example listings; may answer `not_a_brand`), the two-stage classify,
and `build_catalog.build_canonical_name()`.

- **Barcodes and chain codes**: chains that publish them (Montenegro) fill
  `raw_products.barcode`/`chain_sku` in their parser (migration 0045);
  `insert_silver_product()` copies the listing's latest pair onto the silver
  or staging row (`listing_codes()`). `(chain_id, chain_sku)` is unique on
  silver, so a code already held by another listing of the chain (a renamed
  listing) is left off.
- **Product text vs key**: `product_text()` is what the models, `parse_size()`
  and the name builder read; `raw_string` stays the key. For Zegin it's the
  description (the parser's key since 2026-10-28) with YUSCII decoded to
  Latin; Zegin names keep that Latin text after the Cyrillic brand
  (`keep_latin`), pending a Macedonian rewrite. dm's OCR misreads names from day to
  day (13,344 of 22,493 seen on one day only): build its silver with
  `--min-days 2` (`new_listings.MIN_DAYS` does). It counts flyer
  revisions, not days (`revision_days()`: days whose archived image set is
  new; the `text&` files don't count): dm keeps one flyer for days and the
  same image OCRs to the same misreading, so on 2026-11-04 a day count
  passed all 7,976 readings. Before silver, `new_listings.py` runs
  `dm_snap.py`: a reading whose SKU belongs to one known silver row (and
  still looks like it), or whose text is near-identical to one known
  listing with the same numbers and every word matched (`words_agree`:
  ОВЕС/МАНГО or СПРЕЈ/РОЛ ОН never link), joins that row with no model call.
- **New chains go through staging**: `--staging` writes
  `silver_products_staging`/`brand_aliases_staging` and doesn't link
  `raw_products`. `promote_silver_staging.py --chains X [--apply]`
  copies grounded rows (`audit_silver_products.is_grounded`, threshold 55,
  full name vs raw string) into the real tables, links prices, and promotes
  aliases not already cached. Ungrounded rows are dropped. New brand rows
  aren't staged (an unused brand is harmless; a bad alias isn't).
- `translations_offline.py export|import`: brand, manufacturer, chain and
  category names and descriptions in `mk`/`en`/`sq`, translated offline
  (`docs/tasks/translations.md`) and imported into the `*_translations`
  tables with checks (`_check()`); dry run unless `--apply`.
- `silver_offline.py export|import` builds staging rows from a Claude cloud
  session instead of an API; instructions in `docs/tasks/silver-offline.md`.
  The alias cache normally wins over the session's brand; a generic word
  cached as an alias (ЕЛКА on Christmas trees, КИНДЕР on socks) then
  brands the wrong rows. `import --answers-win` lets the session's answer
  win where the two disagree and logs every override to
  `data/logs/silver_offline_overrides_<chain>_<file>.json`. Read the log:
  sessions also invent duplicates of existing brands (Коро Чај, Штарк, Шар);
  pass those cached brands with `--keep-cache NAME` and re-run.
- `audit_silver_products.py grounding|categories|summary` checks existing
  rows. Comparing only the brand to the raw string is useless; compare the
  full `canonical_name`. FKs from `raw_products` and the gold link
  table are NO ACTION: clear them before deleting silver rows.
- Gap fillers: `backfill_silver_brands.py` (rows with `brand_raw` but no
  brand; `--include-unextracted` re-extracts rows with neither;
  `--recheck-no-brand` re-asks old "no brand" answers),
  `backfill_silver_categories.py`. Both re-query their NULL column each run,
  so they resume on their own.
- **Names**: `canonical_name` is Macedonian, `canonical_name_en` English,
  both in display form (user rule): brand first in capitals, every other
  word capitalized, sizes/codes as written with units lowercase, pack count
  by the size ("РИО КАФЕ Екстра 4x200g", "DOVE Original Deodorant Spray
  150ml"). `build_catalog.format_product_name()` does it; silver build, the
  English translator and gold `sync` call it, and `format_product_names.py`
  (dry run, `--apply`) re-formats existing silver and gold rows after any
  script that writes names. The descriptive part comes from the raw text
  (`name_from_raw()`: size/codes and the resolved brand's words dropped,
  Spar's Latin keyboard text turned back into Cyrillic); the model's
  `variant` is only the fallback, because it leaves out the product type
  ("ЛЕБ БЕЛ СЕЧЕН ЖИТО ЛУКС" became "Бел Сечен"). An unresolved `brand_raw`
  stays in the name (it's usually a product word). Sizes print with
  `:g` (a Postgres Decimal prints "41.500").
  `rebuild_silver_names.py --stale` renames rows whose name doesn't start
  with their current brand; prefer it over `--brand`, which re-derives every
  row and loses earlier fixes. `cyrillize_spar_names.py` converts a Latin
  word only when its Cyrillic reading appears in other chains' raw strings;
  re-run it after a Spar re-ingest or a `--brand` rebuild.
- **Packaging words** (`build_catalog.packaging_label()`): the model's
  `packaging` is a guess and means the material, so a name gets "Лименка",
  "Тетрапак", "Шише" or "Пластично Шише" only when the listing says so
  (ЛИМ., ПЕТ, СТАКЛО...), a bottle only on a liquid (ml), a glass food jar
  is "Тегла", and tableware/containers ("СТАКЛЕНА ЧАША", "КУТИЈА ФРИГО") get
  none. Gold matching ignores packaging, so a 330 ml can and a 330 ml glass
  bottle can share a gold product.
- **Missing product words**: `add_product_words.py` (dry run, `--apply`)
  inserts the raw listing's missing product nouns into existing names
  ("ПОДРАВКА Алпска …" -> "ПОДРАВКА Супа Алпска …") and changes nothing
  else. Rules and limits in its docstring. It sets
  `canonical_name_review` (NULL = fine) where a person should look: a
  brand word went in, the noun is still missing, a word repeats, or the old
  name doesn't match the listing. Those catch about half of the ~5% wrong
  results in the hand-graded samples; the rest are mostly clumsy, not wrong.
  Gold names it can't fix by rule go through `rename_gold_missing_words.py`
  (model rewrite + checks + a second family's judge; resumable, state in
  `data/logs/gold_rename/`). It spends Gemini quota: run it after the daily
  gold job (a morning run takes the quota gold needs at midday), and it stops by itself when the quota runs out.
- **Both names, both clean**: `canonical_name` fully Cyrillic (units г, кг,
  мл, л, см, мм, ком) and `canonical_name_en` English, so gold can inherit
  both. `silver_names_backfill.py` (no model) copies English and clean names
  from gold and makes units Cyrillic. `translate_silver_names.py` translates
  the rest and stores `canonical_name_en_confidence` + `canonical_name_en_review`
  (NULL = no review needed); how it scores is in its docstring. Its second
  opinion must be a different model family: Groq and Workers both serve
  gpt-oss-120b, and the same model agrees with its own mistakes.
- `normalize.parse_size()` knows Cyrillic and Latin units and promo
  multipacks ("5+1 ГРАТИС", "18Г 8/1") and Zito's run-on units ("80грКРОМИД").
  A bare "КГ" (no number: "ДОМАТ КГ") or "РЕФУС"/"REFUS" (loose) is 1000 g,
  the same as Ramstore's "1КГ"; a name with no unit stays without a size (it
  may be sold by the piece). Olives: "161-180" is the calibre (olives per
  kg), never a size, and olives with one are sold loose (user, 2026-11-13):
  "161-180 КГ", "161-180КГ", "РЕФ.", Spar's "7/1 KISI" and a bare calibre
  are 1 kg; a printed pack size still wins ("500ГФОЛИЈА" = 500 g;
  `normalize._olive_size`, and `strip_calibre` for `flag_gold_sizes`).
  Fish, seafood, cured meat and wheel cheese the same way: a weight range
  ("ОСЛИЧ 150-250гр", "ЕДАМ 250-300 ГР.", "ПРШУТ 400-700gr") is one piece,
  sold by the kg, so 1 kg unless another weight is printed
  (`_PIECE_WEIGHT_GOODS_RE`). A bonus pack is its total ("500+250МЛ" = 750 ml,
  "200гр+40гр" = 240 g, "500мл+500мл ГРАТИС" = 1000 ml; user decision
  2026-11-12, so price per kg/l is right): only one "A+B", same unit, B no
  bigger than A, no container, glass, perfume or hair-dye kit words; a set of
  different things ("+ 2 ЧАШИ", "0.7Л + 2X50МЛ", "100ГР+200ГР") keeps its
  first size. A bonus pack is its own gold product, never merged with the
  plain one. The free part is `bonus_value` (silver and gold, in size_unit;
  `ParsedSize.bonus`), filled only by `bonus_values.py` (daily, before
  `flag_gold_sizes.py`): silver while its stored size is still the parsed
  total, gold when all members agree. A size changed by hand clears it on
  the next run; never write `bonus_value` elsewhere. "65+ 50МЛ" / "Ф50+50МЛ" / "SPF 50+ 50ml" are age/SPF marks. Percentages and cm dimensions are
  deliberately not sizes. Article codes ending in Л/L aren't litres
  ("Р51810Л", "СА103Л-2", "Л-248"), and over 100 l only bags, bins, boxes and
  freezers count. Diapers are counted, never weighed: "4-9кг" is the baby's weight class and "МАКСИ 4" the size number, so `_diaper_count()` reads "56пар", "56/1", "(2x56)" (a diaper word, or a diaper brand beside a weight class: Becutan teas and soaps keep grams); a count range ("PAM.5/111-112") is
  left unread. Wipes (`_wipes_size()`) read packs as "3Х48", "48/1*3", "48х3",
  "72/1 СЕТ 3/1", "72/1 1/3", "56/1 ДУО ПАК"/"ТРИОПАК", "72/1 2+1" (3 packs) and
  "SET x 3"; wipes given away with another product ("+2 МАРАМИЦИ") aren't wipes.
  "N/1" beside grams (`_weight_beside_pack()`, user decision): drinks, sachets
  and cans print one piece ("ТУНА 170Г 3/1"); bread, tortillas, pita, taco
  shells and tea print the pack total ("ТОРТИЉА 6/1 360ГР" = 6 x 60 g); other
  grams with N >= 12 is a carton note on one item, so the pack is dropped
  (capsule boxes keep it). "1/N" is N pieces except on `_FRACTION_GOODS_RE`
  (pie slices, a cheese-wheel cut "ПАРМЕЗАН 1/8", a 3-in-1 cable): then no
  size at all. The 1 of "20/1 Г.Г." or "76/1 ПАР" is not 1 g / 1 piece; on
  eggs L/M/XL is the size class, never litres. `_not_sizes()` strips text
  that only looks like a size before parsing: a brandy's stars ("METAXA 5*"),
  "2/1"/"3/1" on shampoos and micellar water (2-in-1, not a pack), and a
  needle's or cannula's gauge ("23G" beside ИГЛА, "18G" beside KANILA, is
  not grams; gold's size key adds it, `normalize.needle_gauge()`, so a 20G
  and a 22G box of 100 stay apart). `_pack_after()` reads
  "SIZE x N" as a pack of N for grams and ml only ("15ml x 10"; "капсули x 30"
  stays a count). Buns, flatbreads, doughnuts, muffins, eclairs, kifli and
  croissants print the pack total too (`_TOTAL_WEIGHT_GOODS_RE`), so do PEZ
  refills ("ПЕЗ 51гр РЕФИЛ 6/1" is 6 x 8.5 g). Ramstore
  glues "N/1" to the size ("6/1240Г" is 6/1 240 g, "33/1627ГР" 33/1 627 g;
  `_GLUED_PACK_RE`: only a 4-digit number starting with 1 after the "/").
  dm types "2*38Г" as "2“38Г" (`_QUOTE_PACK_RE`: only with a weight/volume
  right after, so inches like `16" 9155` stay out). Baking sachets with
  "N+M" or "N/1" print one sachet or the box total ("ВАНИЛА 70гр 6+1" is
  7 x 10 g, "KVASEC 28G 4/1" 4 x 7 g):
  `_sachet_total` splits the total when it divides evenly into a usual
  sachet weight (vanilla, baking powder, yeast, cinnamon 5-15 g; pudding
  powder 35-50 g, so pudding cups like Ерман 100Г 2+2 stay per piece).
  Chains type litres as "МЛ" ("ВИНО ... 0.75МЛ", "JOGURT 1.45ML"): on drinks,
  dairy, detergents and softeners (`_LITRE_GOODS_RE`) a number under 5 with
  at most two decimals is litres; elsewhere (pharmacy drops, a 4.9 ml lip
  balm, vapes) it stays ml. On instant-coffee mixes
  ("3ВО1") text can't tell a box from a sachet: Jacobs "24/1" and Zito's
  "КУТИЈА 28*16.5гр" sell at 15-23 den (one sachet), Stokomak's "24/1" and
  Spar's "28*8gr KUTIJA" at 169-462 den (a real box). The parser keeps the
  pack and the single-sachet rows are fixed by hand from the price. Waste,
  freezer and food bags are counted (user decision): "35L 30/1", "35Л/15",
  "60Л/15К.", "26парч." are 30, 15, 15, 26 bags; litres, kg, cm and microns
  stay in the name (`_bag_count()`). With no count printed the volume stays,
  since a NULL size would let gold merge a 35 l bag with a 120 l one.
  Gold's size key adds a counted bag's litres (`normalize.bag_litres()` in
  `build_gold_products._size_key`): FINO's 20 l and 35 l packs of 30 had
  merged once both were 30 pieces. A
  spirit's "15Г" beside a litre size is its age, "96H" on a deodorant hours,
  and a diaper brand beside a weight class ("PAM.1 ... 2-5 kg /50") a diaper
  count. A "400Л" shower gel or "200Л" fairy lights get no size,
  since a wrong size is worse than none (`_implausible()`). A NULL size defeats the gold size guard, so a
  parse gap shows up as bad gold merges. On nail polish, lipstick, hair
  dye and eye pencils a leading-zero number or one after БР./BR. before ГР
  is a shade ("LAK ZA NOKTI 04 GR", "BR.60 GR"), not grams
  (`_SHADE_NUMBER_RE`). Viola's "(x1)" / "(x1 lenta)" is one piece out of
  a box, priced per sachet, ampoule or strip ("TYLOL HOT granuli (x1) /12"
  at 30 den vs 350 for the box): size 1 piece (`_SINGLE_PIECE_RE`), so the
  size guard keeps it out of the box's gold product; such products are
  named "... (1)".
- **Multipacks and last-resort readings.** "МУЛТИПАК 6/1 240 ГР" and Halej's
  "240ГР 8/1" print the pack total (6 x 40 g), like bread and tea. When
  nothing else parses (`_fallback_size()`): a number with a lone П is pieces
  ("ВЛОШКИ 10п", dm's "1П"), but not "П&Г", not after "/" or "+", and not
  a liquid detergent's washes; a trailing "500М" is a cut-off мл for common
  volumes only, never film, cable or clothing (metres); "БАТЕРИИ ... К4" is 4.

## Gold (`build_gold_products.py`)

A gold product is **one exact variant** of one product: a different scent,
flavor, color, fat %, sparkling vs still, or size is a different product
(user decision).

`GOLD_HOLD_CHAINS` (top of `build_gold_products.py`) lists chains whose
silver `sync` keeps out of gold until a person has checked it (user rule for
new chains); remove a slug once its silver is reviewed. `sync` also skips
silver rows with no price at all, so gifts and vouchers (whose placeholder
prices are dropped) stay out of gold.

**Sets** (`sets.py`, user decision 2026-11-12): `set_kind(raw)` is `gift`
(one product plus a free extra or an accessory: "+ПОДАРОК ЧАША", "+2 ЧАШИ")
or `bundle` (several paid products at one price: "СМЕДЕРЕВКА 2X1Л +
КОЖУВЧАНКА 2X1.5Л", Spar's sizes on both sides with no set word). Bonus
packs, N+1 multipacks, a repeated item, "+КУТИЈА" (the pack) and flavour
combos are not sets. A set never shares a gold product with the plain one:
`_fits_existing` refuses via `set_conflict`, `compatible_groups` splits via
`_split_sets`, and `split_bad_gold_groups.py` ("set" reason) keeps the side
the gold name describes. Only a clear set against a clearly `plain()`
listing counts; "SET MERSI 250GR SO VINO" is neither and joins either, and
a sizeless plain listing beside a set stays (Zegin's "NIVEA 93390-00827"
is the set by its code). `set_values.py` (daily, before
`flag_gold_sizes.py`) writes `set_kind` on silver and gold (gold: gift if
any member is, else bundle); bundles are skipped by `flag_gold_sizes.py`
and g34, since their size is one part. A set word with nothing to split
("ИДЦ СЕТ РОУЗ", "СЕТ КОФА СО ЏОГЕР") stays null: nearly all are one kit.

**Release** (`release_gold.py`, user decisions 2026-11-12): a silver row
that joins gold (trigger `silver_check_on_link`, 0057) is
`check_status='pending'` until checked against its raw text and its gold
product (brand family, brand named in the raw, department, size): then
`checked`, or `flagged` with `check_blockers`, re-checked each run until a
person settles it on /admin/to-review's Listings tab (approve, or split it
into its own gold product, recorded as a rejected pair). Held gold products
are listed on the Held gold tab. The app prices only `legacy`/`checked` rows; rows
linked before 2026-11-12 are `legacy`. Rows not in gold whose department is out of scope
(clothing, toys, ...) are `out_of_scope`, not `pending` (release_gold.py sets
it each run and reopens a row whose category moves into scope). A new gold product is
`status='pending'` (the column default) until every property is set, it has
a `gold_product_images` row and every member is checked (`release_blockers`
says why not). A released gold product stays live when a new row joins it;
only that row waits. Gold that existed on 2026-11-12 was set `released`.
Pending products still merge and match; merging a released one in keeps the
keeper released.

**Review decisions** (`apply_review_decisions.py FILE... [--apply]`, dry run
by default): another Claude account reviews a dump and pushes
`decisions/<date>-<topic>.jsonl` to the `review-decisions` branch (format in
the `db-2026-11-14` release's REVIEW-NOTES). confirm/wrong/unsure become
`quality_reviews` rows from system user `reviewer-claude` with `model` set
(migration 0058; null = a person, never overwritten); a `change` applies only
while the field still holds `old`; unlink/merge/delete/add_image are only
listed for the owner. "Reviewed" means a `quality_reviews` row with verdict
`ok`; `checked`/`released` alone are the automatic pass.

**English names**: splits and `sync`'s fallback create gold products with
the Macedonian name only. `fill_gold_english()` gives them one from their
best unflagged silver member (display form, gold brand first); the split
paths call it and the daily job runs `build_gold_products.py fill-english`
after the brand sync. Products whose only candidates are flagged for review,
keep Cyrillic or disagree with the gold size stay empty for a person.

Subcommands: `sync` (cluster silver rows not yet in gold), `multi-chain-merge`
(the daily merge: gold products whose chain sets don't overlap, single-chain
ones included; branded ones blocked by brand family + **department** + size,
since chains file one product under sibling subcategories; unbranded ones by
subcategory + size; shows every raw listing; keeps the product with the most
chains; a pair the model names but whose every listing pair has words on both
sides that the other lacks, `variant_guard.names_differ`, is not merged: it
waits in To review -> Duplicates), `cross-chain-merge` (older, single-chain only, names only, blocks
with an unbranded product; no longer in the daily run), `recheck-merges` (re-run the guards
over existing multi-chain products). All take `--dry-run`; run a small
`--like`/`--limit` pass and read the log before a full run.

The two merge passes remember answered sections in
`data/gold_merge_checked/<pass>.txt` (a hash of each section's prompt text)
and skip them while unchanged, so each day's quota goes to the backlog;
`--recheck` re-asks them (after a prompt or model change). Delete the file
to start over.

Every merge goes through deterministic guards, whatever the model said:

- **Size and brand**: `compatible_groups()` splits a model cluster into
  groups with one unit type, pack count, size and brand family;
  `_fits_existing()` checks a candidate against the rows already in the gold
  product.
- **Same chain**: two rows from one chain can't share a gold product unless
  `_same_listing()` says they're the same listing (same words in any order
  after dropping promo words, units and one typo).
- **Across chains** (`variant_guard.py`): curated groups of mutually
  exclusive variant words (grains, flavors, colors, milk types, ...) and
  strength percentages at least 2 points apart; plus a brand-line rule (two
  brands of one family conflict unless one listing names the other, with
  maker-named brands exempt). Add a variant member only for a real
  conflicting pair, and run `tests/test_variant_guard.py`.
- **Learned brand lines** (`variant_guard.learn_lines`, loaded per run by
  `load_lines()`, ~12 s): a chain listing one brand family twice at one
  size, the two listings differing by a word or two each, sells two
  products, so those words are the family's line words (Dove КРУША / ФРЕШ,
  STR8 ВАЈЛД БИТ / РЕД КОД, Essence shade 03 / 08). Two listings conflict
  when each names a line word the other lacks and that pair was sold apart
  at 2+ chains (3+ when the two listings shared no other word; numbers at
  one). Chain wording never conflicts because no chain sells "ТУШ ГЕЛ" and
  "ГЕЛ ЗА ТУШИРАЊЕ" side by side; `same_word()` folds spellings, word
  endings (бела/бело) and abbreviations. `_fits_existing()` also refuses a
  listing naming no line beside listings that all share one ("ДЕО РЕКСОНА ЗА
  МАЖИ" beside КВАНТУМ), and a second department. A gift set never joins a
  single item (`is_set()`): it takes an added item ("+ ГЕЛ", "/ШГ", "СО 2
  ЧАШИ", "+ПОДАРОК ФИЛЏАН"); a bare "СЕТ" doesn't speak, since chains put it
  on kits that are always sets and leave it off the same product. Product
  words chains word freely (БОЈА, СОК, ЧАЈ, САЛАМА...) are no line, and
  `_LINE_SYN` folds synonyms (УСТА/УСНИ, ПАУЕР/ПОВЕР, СТАПЧЕ/СТИК). Measured
  2026-11-05: refuses 17 of 26 bad merges people split by hand (old rules 8);
  a `recheck-merges` dry run flags 525 existing products, hand-reviewed at
  72% needing the split (334 yes, 127 no, 64 unclear), so don't run it with
  `--apply` unreviewed; `recheck_merges(only=...)` applies just a reviewed
  plan, and never moves a manual link out).
- **Price** (`price_guard.py`, from the 2026-12-22 reviews): a listing
  with no brand joins a branded product only at a price within 30% of a
  branded listing's, or when both print the same model code (3+ digits
  that aren't a size); and two unbranded non-food listings at different
  chains (`NONFOOD_DEPARTMENTS`) don't share a product when their prices are
  more than 1.6x apart without a shared code. Food keeps no unbranded price
  rule: second class, a "-50%" sticker or a butcher's price is the same
  product priced differently. Prices are each listing's latest regular
  price (`latest_prices()` for sync's listings, ~10 s for 67k; `_PRICE_SQL`
  per member, ~10 ms a row); unknown or 5 den and less never
  conflict. `compatible_groups()` applies it in sync, `_fits_existing()`
  in sync's joins and every gold merge.
- **Manual links are anchors**: `source = 'manual'` is a person's link, a
  reviewed fix, or one its barcode confirms. `split_bad_gold_groups.py` never
  unlinks one, `split_gold_variants.py` skips a product whose same-chain
  rows include one or share a barcode, and `recheck-merges` never moves one
  out (the cleanups had undone hand fixes the next morning).
- **Barcodes** (`gold_product_barcodes`, one product per barcode): Montenegro's
  printed ones (source `chain`, ~12.7k) and dm.mk's matched to dm.hr / dm
  Serbia (silver `barcode`, log `data/logs/dm_barcodes_*.json`; see
  `docs/barcodes-and-product-data.md`). A merge moves the merged product's
  barcodes to the keeper; the cleanup moves an emptied product's barcodes
  after their listing (the FK cascades as a backstop). Montenegro reuses a
  barcode across sizes and variants, so a shared barcode still has to pass
  the size and variant guards.
- **Barcode sightings** (`barcode_sightings`, migration 0114;
  `barcode_sightings.py`): every code we find, with its source, page,
  what the source printed and the product it seemed to be. Evidence, not
  truth: `gold_product_barcodes` stays the confirmed list. Anything that
  finds a code calls `record()` (chain feeds, shop and maker pages, GS1,
  labels, RS/HR matches, image reads, search indexes), unsure ones
  included, with a confidence (0.95+ only when the script or a person
  checked name, variant and size). A review's "not this product" is
  `rejected` and sticks; `refresh()` derives the rest (confirmed / conflict
  / lead; `gtin14` is the zero-padded code, so "59099611" and
  "0000059099611" are one). `promote [--apply]` copies a code into
  `gold_product_barcodes` only when nobody owns it, its live sightings name
  one released product, the checksum is valid, it isn't a restricted prefix
  (02, 04, 05, 20-29; EAN-8 0/2), no local source prints another size, and
  one Macedonian source is at 0.95+ or two agree at 0.8+. RS/HR matches,
  image reads and search indexes never promote on their own. Gold merges
  move sightings with the barcodes; listings' sightings follow their
  listing on each `refresh`. Not scheduled yet: `backfill` (dry run,
  `--apply`, `--audit DIR` for PR #249's CSVs) filled it once.
- **Loose goods** ("1КГ", "КГ", "REFUS" or no unit): `_size_keys()` counts an
  unbranded product with no size as 1 kg when a real 1 kg listing is beside
  it, so KAM's unit-less produce meets the others while an unbranded candle
  still meets a branded sizeless one; the multi-chain prompt tells the model
  these spellings are one product.
- **Sold by weight** (`gold_products.sold_by_weight`, `sold_by_weight.py`,
  daily before `flag_gold_sizes.py`; dry run writes
  `data/logs/sold_by_weight.csv`): what the shopping list counts in kg. A
  1 kg size isn't enough (flour): a listing must read as loose ("РЕФУС", a
  "КГ" with no number, "1КГ (Р)"), or the product be `raw_bulk` with "1КГ".
  Any packed or per-piece listing keeps it in pieces; "(Р)" alone proves
  nothing ("ПАРЧЕ (Р)").
- **`split_bad_gold_groups.py` must follow the merge rules**: it compares
  departments (not subcategories), and a listing with no size never splits
  a group (a gap, not a conflict: `size_keys()`; beside 1 kg it counts as
  1 kg). Only two stated sizes that differ split. Its price rule (more than 2x
  apart) skips groups with one brand family and one stated size on every
  member (`price_vouched()`): chains really price one product 2x apart (Dim's
  Milka at half the others'). When it used subcategories it unlinked 2,496 of one day's
  department-level merges; change both together. Its catch-all rule
  (`is_bucket()`: 7+ rows and more than two per chain) is table-tested in
  `tests/test_split_bad_gold_groups.py`; a plain row count split products
  sold at every chain each morning.
- **Category after a merge**: `recompute_gold_attributes()` takes the
  members' most common category (ties keep the current one); brand still
  needs every member to agree.
- **Rejected pairs**: `apply_gold_merge()` refuses any pair a person
  rejected (`rejected_pair()`); splits are recorded the same way.
- `parse_response()` must cope with Spar's bare backslashes in echoed text.

Maintenance (dry run by default, logs in `data/logs`): `split_gold_variants.py`,
`split_bad_gold_groups.py` (both skip anything a person approved),
`find_exact_duplicates.py`/`find_fuzzy_duplicates.py` (write
`gold_merge_candidates`; fuzzy at 95 with a number-mismatch guard, pairwise
only). `find_gold_duplicates.py` (dry run, `--apply`, `--brand`) is the
cross-chain one: same brand (or category when unbranded), size and name
numbers (shade 06, 2.8%), no chain in common, no variant_guard conflict,
script-normalized names token_set >= 90 and token_sort >= 70, never a pair
already rejected. Pairs become groups where every two products are a pair
(complete linkage) and no two share a chain; a group is queued when its
weakest pair scores `--min-score` (90) or more. Each `--apply` replaces the
script's still-pending groups. They show on /admin/to-review's Duplicates
tab (surest first); merging (all or the ticked ones) goes through the API's
`mergeGoldProducts` and points other pending groups at the keeper;
"not the same" rejects the group, i.e. every pair in it. Most duplicates
come in twos (2026-11-27: 2,902 groups of 2, 104 of 3, 4 of 4). Not
scheduled: run it by hand after big merges.

**Wrong department**: multi-chain-merge never compares across departments,
so one chain's listing in the wrong one keeps a product from ever matching.
`find_cross_department.py` (read-only; `--write` saves the full list as
JSONL) flags gold pairs with the same brand family and size, no shared
chain, different departments and names ≥ 85 alike once the leading brand
words are dropped (family members name different lines: ПОДРАВКА/ЛИНО
Ванилино). Quality check g32 counts them. They're candidates, not verdicts:
some are different products one word apart, so judge each (several
independent runs, act on agreement) before moving categories or merging.

**Line split across two brands**: when a maker and its line are both
brands (Рошен / Ловита), chains split the line's listings between them and
the same product sits under two brands. `find_gold_duplicates.py` and the
audit compare one brand at a time, so those gold products are never merged.
`find_line_splits.py` (read-only, about 6 s; `--write` saves JSONL) flags
brand pairs whose listings name each other, at least 2 each way (whole
words after transliteration; a name inside the brand's own name, "Лукс" in
"Жито Лукс", doesn't count), and lists the likely duplicate gold between
them (same department, unit, size, pack, no shared chain, same numbers,
names ≥ 85 alike without either brand's words). Quality check b16 counts
the pairs (95 after the 2026-12-08 clean-up, nearly all with no duplicate
gold between them: only the brand page a product shows on differs). Fix
with the brand-fix-pass skill: move the line's rows, add a
`brand_rules.py` rule, merge the pairs that are one
product (`rejected_pair()` still applies). The nightly audit also writes
each pair as a `line_split` finding (To review -> Audit): products = its
likeliest duplicate pair (Merge settles it), score >= 4 only with one, so
pairs with no duplicate sit below the default filter. "Looks right" there
sticks until a new duplicate pair appears. Pairs listed in
`data/line_split_ok.txt` ("A | B") are skipped everywhere.

**Audit findings** (`audit_gold_findings.py`, nightly in `run_gold_daily.sh`
after `chain_stats.py`; dry run by default, `--apply` writes): possible
wrong matches and duplicates into `gold_audit_findings` (migration 0094)
for a person. It never merges or splits. Kinds:
- per product: `price_outlier` (a chain more than 1.6x from the others'
  median, each chain at the median of its last 7 days in
  `gold_chain_prices`: chains publish on different days, so one day rarely
  holds two; loose produce x0.3, per kg vs per piece), `unit_price` (the
  same gap, explained by a pack count in the listings: Viola's per-sachet
  "(x1)", Zegin's "/20" cartons; a pricing problem, x0.3),
  `word_conflict` (curated opposites, "без X" or "нон-X" vs X, variant_guard
  groups, one-sided markers like refill only with a price gap, and a chain
  lacking a word all others share at a price gap: that last one alone is
  strength 0.5, often a dropped brand word), `category_split` (departments 1,
  categories 0.6), and gold_audit's `brand_mismatch` (x0.3 when that chain
  prices like the others: mostly an abbreviation like "PAM." or a common
  word that is also a brand), `code_conflict`, `size_conflict` (dropped when
  size x pack count agree: 20 x 2 g = 40 g);
- per pair: `same_name` (0.3 when both sit only at one chain: a naming job)
  and `near_duplicate` (find_gold_duplicates' rules looser, but names that
  conflict, a marker on one name, or prices over 1.3x apart are dropped).

Score = strength x impact (chains priced, users and receipts; held products
x0.5) x (1 + 0.5 per other kind on the product). Rows are unique per (kind,
fingerprint of the listings seen): found again updates the row; a person's
`correct` holds until the listings change; an open row not found again
closes as `fixed` (listings changed) or `gone` (same listings, condition
cleared) and reopens if it comes back. Writes
`data/logs/gold_audit_findings_<date>.md`; about a minute.

Gotchas: Spar writes "]" for "ќ" ("LE]A" is леќа: `tokens()` maps it).
"ГЛУТЕН ФРИ" and "ЗЕРО ШЕЌЕР" mean without, like "БЕЗ". Chains call one
product cream or lotion (Mixa), so that's no opposite. The known-good set
(`gold_audit.known_good_ids`) is no clean baseline for false alarms: on
2026-12-04 it still held wrong merges (Megle butter with Vajkrem, Pami peanut
butter with its cocoa spread). Against that day's hand fixes, the pre-fix
snapshot flagged 40 of 70 products a listing was moved out of; the misses
were mostly one-listing Osogovski and Neutrogena fragments.

**`quality_checks.py`**: the daily read-only report (39 checks: `c` categories,
`b` brands, `s` silver, `g` gold, `p` price links). Writes `data/logs/quality_<date>.json` and
`.md`, no LLM or network calls, read-only connection, always exits 0. Each
check reuses the pipeline's own helper; thresholds are constants at the top.
Notable: g26 compares regular (not promo) prices by `(chain, raw_string)`;
b13 flags non-spelling aliases used across 3+ brands; p32 counts zero and
placeholder prices (up to 0.11 ден: Zegin's 0.01 gifts, Zito's 0.10
vouchers), which `parse.fix_zero_price()` turns into the regular price or
drops. Real prices that low exist: Viola's per-ml/gram chemicals ("AQUA
DESTILATA 1ml" 0.02, kept), Montenegro's 0.43 cup. Don't use "under 1 ден".
g35 and g36 (`english_name_checks.py`) read gold's English names: g35 flags
a Macedonian word left in Latin letters when most other names translate it
("Alpska Salami"), g36 a size the Macedonian name prints and the English one
lacks or prints differently. Words we keep on purpose go in
`data/english_kept_words.txt`, one a line, after reading the names.

## Product data (Open Food Facts)

`import_open_food_facts.py` matches every barcode we hold (silver, staging,
`raw_products`) against Open Food Facts' nightly Parquet export,
downloaded by hand to the gitignored `data/openfoodfacts/food.parquet`
(~8 GB; DuckDB reads it in seconds), and upserts `product_data`
(source `open_food_facts`): nutrients per 100 g, NOVA, Nutri-Score,
allergens, ingredients, front-photo URL. Use the export, not the API: the API
allows 15 product reads a minute and answers 429 above that (a 59-barcode
API test lost 34 to 429s). Data is ODbL and photos CC BY-SA, so the app must
credit Open Food Facts where it shows them.

**Label data** (`product_label_data`, one row per barcode and source:
`gs1_mk` from `fetch_gs1_labels.py`, `paket`, `manufacturer`): a maker's
site that prints no barcode (vincinni.com: nutrition tables as images,
ingredients in English) gets rows that name the gold product instead
(`gold_product_id`, migration 0098), one per product and source; a gold
merge moves them. The product page reads the maker's row first, then
GS1, then the rest, then Open Food Facts, and prefers a Macedonian
ingredient list. `label_facts.py` reads Macedonian text only, so English
lists add no diet facts. The Vincinni catalogue and the nutrition read
from its images are in `data/brand-catalogs/vincinni_*.json`.

**Ramstore's web shop** (`ramstore_labels.py fetch`, then `load [--apply]`):
SKU, categories, what the product is, ingredients, storage, maker and
importer from ramstoredodoma.com.mk, saved in
`data/brand-catalogs/ramstore_products.json` (3,047 products, 2,530 with
ingredients; resumable, 4 hours or more for the ~3,460 sitemap pages, and
the shop can answer 503, which stops it) and loaded with source `ramstore` by gold product
(no barcode on the pages; listings match by name). The description is six
lines in a fixed order. Some pages carry another product's text, so `load`
holds back and lists a page whose description shares no word with its name
or category, unless a person's verdict in `data/ramstore_label_review.tsv`
says otherwise (364 "ok", the wrong texts and adverts "wrong"; a page judged
wrong later loses its row on the next load). It also writes the shop's SKU to
`silver_products.chain_sku`. `label_facts.py --source ramstore` turns the
lists into diet facts; "може да содржи" / "траги од" never count as
contained. The maker line is evidence for a brand's manufacturer, not
applied anywhere. Redirects aren't followed (delisted products go to
`/search`, disallowed).

## Images

- A gold product has several images (`gold_product_images`, by `position`);
  `gold_products.image_url` is the first one's URL. Write them only through
  `gold_images.py` (`add_gold_image`, `remove_gold_image`,
  `replace_gold_image_url`, `move_gold_images`), which keeps `image_url` in
  sync; the matchers append, they no longer overwrite. Rows from before the
  table have source `legacy`. A gold merge must call `move_gold_images`
  before deleting the merged product (images cascade on delete);
  `build_gold_products.py` merges, `dm_fix_names.py` and the API's merge do.
- **Never hotlink an image** (owner's rule): the site shows only copies on
  R2. Migration 0093 makes the database refuse any other URL in
  `gold_products.image_url`, `gold_product_images.url`, brands' and chains'
  `logo_url`/`image_url` and `manufacturers.logo_url` (own R2 outside
  `review/`, or `/uploads/`). Confident matches are downloaded and stored
  straight away (`image_store.py`: `gold_images.add_gold_image()` stores an
  outside URL under `products/` and keeps it as `source_url`; logo writers
  pass the found URL through `store_logo()`). Unsure ones go to To review:
  the suggestion scripts save the file locally and copy it to R2 `review/`;
  accepting moves it to its place, either decision deletes both copies.
  Raw source columns (`silver_products.image_url`, `product_data.image_url`)
  aren't shown and stay as fetched.
- Products: `match_image_search.py` / `match_gold_images.py` (translate to an
  English query -> DuckDuckGo image search -> LLM verify), then
  `detect_watermarks.py`. A wrong image is worse than none: verify by looking
  at the image, not its title. Most gold images were picked by hand.
- `download_gold_images.py` saves every gold image to
  `data/gold_product_images/<image id>.<ext>` for the move to Cloudflare R2.
  `upload_images_to_r2.py` (dry run, `--apply`, `--rewrite-urls`) sends those
  (as WebP: `products/<image id>-<hash>.webp` at 1600 px and a 320 px
  `products/<image id>-<hash>-thumb.webp`, which has no column of its own;
  the hash is of the source file) and `data/uploads/{brands,chains,manufacturers,products}/`
  up (the API's admin upload already copies brands, chains and products itself), skips keys already in the bucket, and logs every URL it
  rewrites. Needs the `CLOUDFLARE_R2_*` keys in `.env`. Keys carry a content
  fingerprint, so objects go up with `Cache-Control: public, max-age=31536000,
  immutable` and a changed image gets a new key. `--products-only` skips brands, chains and manufacturers. Product images, brand, chain and maker logos all point at R2
  (`--rewrite-urls`). It lists the bucket once (1,000 keys a request) to skip what's
  already there. Web lists show R2 thumbnails only with
  `NEXT_PUBLIC_IMAGES_URL` (the R2 public base) in `apps/web/.env.local`. The bucket still holds
  `products/<gold id>-...` objects from earlier uploads (named by gold id,
  before images had their own ids), which nothing references. The logo passes store what they find on R2
  themselves (`image_store.store_logo()`); `download_remote_logos.py` only
  matters for rows written before 0093.
- **Generic photos** (`generic_images.py add|list|upload|apply`): one
  photo of a loose good (walnut kernels, black sunflower seeds, produce,
  counter meat, bakery) for every gold product sold loose by weight
  (рефус, чаша, КГ), never for a packaged product. The library is
  `data/generic_images/<kind>/<slug>.<ext>` + `manifest.json` (labels,
  source); each photo goes to R2 once as `generic/<kind>/<slug>-<hash>.webp`
  (+ thumb) and gold rows link to it with source `generic`, which
  `download_gold_images.py` and the URL rewrite skip. Started 2026-11-24
  with bako.mk's bulk photos (user's OK).
- `match_montenegro_images.py`: photos from Montenegro's distribution catalog
  (montenegrofoods.mk WordPress posts) for gold products of the brands it
  distributes; brand family + size + every title word must match. Dry run
  first; wrong pairs go in its `EXCLUDE`.
- `chain_site_images.py`: photos from the chains' web shops for imageless
  gold, **queued as suggestions** (To review > Images), never applied. The
  page comes from the chain's own listing name: KAM
  `/categories/<Latin name>` (JSON-LD Product), Ramstore
  `/<lowercase name with ->` checked against its sitemap first (`/search?`
  is disallowed). 1.5 s apart, UA smetka-image-fetch/0.1, stops a chain on
  403/425/429; misses are cached for 30 days in
  `data/cache/chain_site_images/`. `run_gold_daily.sh` runs it for gold
  from the last 7 days. The photos are the chains' (often licensed stock):
  the user is asking the chains for permission, so keep the source page.
  Our Ramstore and KAM listings carry no SKU, hence the name match.
- **Review TSVs** (gold id, name, URL, note): `match_gold_images.py
  --apply-review TSV` writes the images checked by eye (only to products
  with none; `--extra` adds to products that have some), no cap on the
  count; `--min-chains N` limits a search to the widely sold. An extra
  image must be the same product (variant, pack format) from another
  angle, never a similar one. Another size of the same pack is fine (a
  50 g Toblerone for the 100 g bar; user rule): keep it and flag it, so
  an exact-size photo can replace it later; no watermarks (zegin.com.mk), shop badges
  (bigshop.mk) or other markets' packs. Images you aren't sure of go to
  `suggest_gold_images.py TSV`: it downloads them to
  `data/uploads/suggestions/` (rasters of 200 px or more), copies them to R2
  `review/` and queues
  `gold_image_suggestions` rows for the admin's To review > Images tab,
  which uploads an image only when it is accepted.
- **Which listing a photo was found for** (migration 0110):
  `gold_product_images.found_for_silver_product_id` (and the same column on
  suggestions) names the listing a search used when it wasn't the gold name:
  `chain_site_images.py` sets it, `suggest_gold_images.py` takes it as a
  fifth TSV column, `add_gold_image(found_for=)`. A wrong merge lets a search
  find one member's photo for the whole product; when the split comes, a
  trigger queues such photos on To review > Photo checks (also photos added
  while a listing of another brand family was there). Set it whenever a
  search is for one listing.
- **Photo labels** (migration 0111): `gold_product_images.shows` is what the
  pack shows (brand, product, variant, size as printed), written by a photo
  review; `size_differs` marks another size of the same pack, kept (user
  rule) until an exact-size photo replaces it (the admin shows "other size").
  `apply_photo_review.py FILE... [--apply]` applies the `review-photos`
  branch's decisions: wrong photos removed (only while still on the
  product), labels and size flags written, unsure and note lines listed
  for the owner. A label is also written when a photo comes in (migration
  0112): `chain_site_images.py` stores the shop page's product title,
  `suggest_gold_images.py` takes it as a sixth TSV column,
  `add_gold_image(shows=)`, and an accepted suggestion carries it over. Such
  labels are unreviewed (`shows_reviewed` false); an `ok` from the photo
  review, or a label typed on an admin upload, makes them reviewed, and only
  reviewed labels are the product page's alt text. Monthly:
  `export_photo_review.py <review-photos worktree>/review/photos/cases
  [--since DAY]` exports the unreviewed photos not yet exported as the next
  batches; push them to the `review-photos` branch for the other account.
- Brand logos and images you aren't sure of (an old logo, a sub-brand's,
  too small) go to `suggest_brand_images.py TSV` (brand id, kind, file or
  URL, source page, note) or its `queue_brand_image()`: To review > Brand
  images, applied only when accepted.
- `match_brand_website_images.py` crawls brands' own sites (JSON-LD
  products). It needed per-site work for most brands; search scales better.
- **Every image search collects label data too** (user rule, 2026-12-15):
  the page a photo comes from often prints the barcode, nutrition and
  ingredients. Scrape them in the same pass (empty when absent), save them
  with the source URL in `data/brand-catalogs/`, and load them: every
  code into `barcode_sightings` (`barcode_sightings.record()`), confirmed
  ones into `gold_product_barcodes`, the label into `product_label_data` (by
  barcode, or `gold_product_id` when the page has none; source named after
  the site). Report them beside the photos.
- **Save all research in `data/brand-catalogs/`** (user rule): catalogs
  (PDF + text), product lists with sizes and URLs, image URLs, cut-out
  photos and maker evidence, with a section in its README, in the same
  turn they're found. Check there before researching a brand again.

## Python gotchas seen here

- psycopg returns `uuid.UUID`, LLM JSON gives strings: `UUID(x) == "x"` is
  False, so an in-Python membership check silently matches nothing. `str()`
  both sides. (SQL parameters are fine.)
- Never trust an id from a model: check it was one you showed it before it
  reaches SQL. Wrap per-item writes against the DB's own exception types, not
  only the `ValueError`s you raise.
- In a loop that deletes or merges, re-check that **every** id you write to
  still exists, and commit per unit of work.
- JSONB parameters need `psycopg.types.json.Jsonb`, not `Json` (that binds as
  `json`).
- Pending `gold_merge_candidates` have `keeper_gold_product_id` NULL, so a
  "member <> keeper" filter is NULL-false for all of them.

## Tests

`uv run pytest`. DB-backed tests need `DATABASE_URL` pointing at a throwaway
Postgres with `services/api/drizzle/*.sql` applied, and skip without it. They
build a scratch schema first on the search_path and never touch real rows.
The table-driven tests (`test_number_parsing.py`, `test_normalize_size.py`,
`test_naming.py`, `test_gold_listing.py`, `test_llm_helpers.py`,
`test_variant_guard.py`) hold real failing examples; add yours when fixing a
bug. `xfail(strict=True)` marks code that disagrees with this file.

## Known gaps

- **The drizzle migrations don't match the real database**: a fresh build has
  no `gold_merge_candidates`/`gold_merge_candidate_members` and still has the
  dropped `products`/`product_aliases`/`merge_candidates`. Some tests create
  those tables themselves. Needs a catch-up migration.
- HR isn't scheduled (dm.hr URL); RS history is discarded; KAM isn't
  backfilled.
- Image scripts don't apply the comparison scope.
- Silver isn't scheduled. Vero, KAM, Ramstore, Spar, Kipper, Stokomak,
  Atanasovski, Zito, Montenegro, Dim, Zurmarket, dm, Zegin, Eurofarm, Viola, Amaro and Tinex
  reach gold (Tinex released 2026-11-25).
- **Store addresses**: only KAM and Kipper (with coordinates), Ramstore, Vero,
  Montenegro, Tinex, dm, most of Zito and half of Dim have street addresses
  in `stores`; Spar has a name, town and pin, and Stokomak, Zegin, Zurmarket
  and Viola only branch names (towns now filled by `geocode_stores.py
  --towns`). Receipts find their store by address (`services/api`
  `matchStoreByAddress`), so these chains' receipts get a chain but no
  store. Exact pins from Google cover 55 stores so far (above);
  the rest of Google's matches wait on its daily cap.
- No price-outlier or brand-consistency audit exists for the
  silver/gold tables (the old `products`-table versions were removed).
