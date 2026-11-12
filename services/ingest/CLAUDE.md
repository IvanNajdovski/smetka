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
  (`SMETKA_ACTOR`, default `claude-code`; the API scheduler sets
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

- **Daily order, per chain: ingest → silver → gold sync**, then once a
  day the passes across chains. As soon as a chain's download ends,
  `run_daily.py` reseeds and parses it (parse thread), then
  `chain_pipeline.after_parse()` builds silver for its new listings
  (`new_listings.run(day, chains=[c])`) and runs gold `sync --chains c`
  (enrich thread). One chain at a time per thread, so a slow silver step
  never holds up the next parse; `poll_daily.py` does the same per polled
  chain. Once **every chain is in** (`day_complete.py`: today's
  `run_daily.py` finished and every probed chain is in today's poll state;
  normally by ~16:30, after the 16:00 deadline) the API scheduler starts
  `run_gold_daily.sh` (merges, splits, report, snapshot), 17:00 at the
  latest. A chain that republishes later still gets its own sync; its
  cross-chain merge waits a day.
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
  silver, seen that day and first seen in the last `WINDOW_DAYS` (7), get
  silver (`build_silver_products.run(since=, first_seen_since=)`,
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
  proverkanaceni.mk (Viola, Stokomak, Zito) prints no real update time (its
  "последно ажурирање" stamp is the render time), so they stay at 11:00.
  **Trial to 2026-11-16**: `freshness_trial.py fetch` at 10:05 (biggest store
  per chain) and `compare` after `run_daily.py`, verdicts in
  `data/logs/freshness_trial.md`; if 10:05 always matches 11:00, start those
  three earlier and remove the trial (script + the API's 10:05 cron).
- **RS daily** (`run_rs_daily.py`, 11:15): `rs_fetch.py` -> `parse_rs.py`.
  Off since 2026-11-06 (MK only for now); `INGEST_RS_ENABLED=true` in
  `services/api`'s `.env` turns it back on.
- **HR**: `hr_fetch.py` + `parse_hr.py`, run by hand (see HR below).
- **Gold daily** (`run_gold_daily.sh`, the API scheduler, once every chain
  is in; 17:00 at the latest): gold `sync` (what per-chain syncs left), then `multi-chain-merge` only
  if sync finished, then `split_gold_variants.py`
  and `split_bad_gold_groups.py`, a gold-brand sync from members,
  `flag_gold_sizes.py --apply` (gold names that state a different size
  than the size columns -> `gold_size_reviews`, the `/admin/to-review`
  Sizes tab; a reading is `suggested` only when the readings share a unit
  and it alone is near the category's typical price per kg/l/piece; rows
  you settled stay settled until the gold size or name changes),
  `quality_checks.py`, and a snapshot (last 3 kept). Logs to
  `data/logs/gold_daily_<date>.log`; check that log, not a session.
- **Run log**: `run_log.py` writes what each run did for the admin Runs
  page: `ingest_run_chains` (poll's probe, `archiver.py`'s archive and
  `parse.py`'s parse, per chain, as they happen), `silver_runs`
  (`new_listings.py`) and `gold_runs` (`run_gold_daily.sh`). The scheduler
  opens and closes ingest/gold runs and passes `SMETKA_INGEST_RUN_ID` /
  `SMETKA_GOLD_RUN_ID`; `new_listings.py` sets `SMETKA_SILVER_RUN_ID` for
  its silver step; `build_silver_products.py` and `build_gold_products.py`
  run by hand open a `manual` run of their own (`run_log.manual_run`).
  Writes are best-effort: a failed one prints a warning and the run goes on.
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
- **Silver**: new listings get silver at the end of each MK ingest
  (`new_listings.py`, above). Bulk silver for a whole chain is by hand
  (`silver-for-chain` skill); it spends LLM quota.

## Archiving and parsing

`archiver.py` fetches; it never parses. Raw files go to
`ARCHIVE_ROOT/blobs/<sha256>`, and `manifests/{date}.json` lists what was
fetched that day.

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
  ~40 min), 2 for Zito/Stokomak/Viola (one proverkanaceni.mk server) and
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

No two chains share code unless they share a platform. Verify a new chain
live before assuming it matches anything here.

| Chain | Source | Notes |
|---|---|---|
| `vero` | static HTML pages per store | Store list from `index.html`, walk pages until 404. Includes 3 "Џамбо" stores. No coordinates. |
| `kam` | dated PDF per store | Store roster and file paths from `POST kam.com.mk/ShopsWeb/LoadShopList` (has city and coordinates). pdfplumber tables. PDFs list in-stock items only (no "Не" rows): a product missing from a KAM day doesn't mean KAM stopped selling it, and the archive has gaps in September. |
| `ramstore` | one big HTML page per store | Roster from `/marketet/`. A page can hold 16k+ rows. |
| `kipper` | WordPress admin-ajax (POST) | Roster from paginated `/marketet/{n}/`; post ids come from the listing cards. Keep paginating past the apparent end (150 looked final; 164 is real). No addresses. |
| `stokomak`, `zito`, `viola` | `*.proverkanaceni.mk` | One vendor; `zito`/`viola` reuse `stokomak`'s `list_stores()`/`discover()`/`parse()` via a `base` param. 100 items/page, page count from page 1. |
| `zurmarket`, `dim` | `ceni.zur.mk` admin-ajax (POST) | admin-ajax is always at the site root; each chain has its own `action` string (read it from the embed page, don't guess). Its "Промоција" label is on every row, so `is_promo` = `price < regular_price`. No `promo_start`. Thousands comma. No category data. Names are typed in the old Macedonian keyboard setting (`` ` ``=Ж, `]`/`}`=Ќ, `|`/`\`=Ѓ, `£`=Ч, stray `?`/`!`); `clean_name()` maps them back. |
| `spar` | JSON API `api.prod.spar.mk` | Separate from Dim despite spar.mk redirecting to dim.mk. `per_page=500` max. Names are YUSCII (`^ORAPI MA[KI` = ЧОРАПИ МАШКИ), decoded in `parsers/spar.py`. Its category field is junk. Availability filtered client-side. |
| `zegin` (pharmacy) | per-branch PDFs on a Drupal site | Two listing pages cover all 78 branches; the filename gives `external_id` and name. Header rows only on some pages; dates `dd/mm/yyyy`; some promos print start after end (kept as printed). The name column is cut at ~18 characters and isn't unique ("DR.THEISS LACALUT" covered 36 products), so `raw_string` is the description column; text is Latin with YUSCII stand-ins (`^`=Č, `~`=č, `[`=Š, `@`=Ž). Medicines go to the department Здравје. |
| `eurofarm` (pharmacy) | online-store JSON API `e-eurofarmapteka.mk` | No per-branch disclosure exists; captured as one synthetic "online" store (user decision). POST form field `data` holding a JSON string; `limit` capped at 100. Promo only when `0 < acena < cena`; the flags are unreliable. |
| `dm_mk` (drugstore) | Publitas image flipbook + its page text | `spreads.json?version=&page=N` lists the page images, **80 pages a response** (decorative cosmetics has 147; pages 81+ went unarchived until 2026-11-08; past the end it answers 400). The same responses carry each page's PDF text, one table cell a line; the adapter archives them too (`text&category=X&part=N`). OCR (`pytesseract`, `mkd`, no LLM by user request) on the `at2400` image gives rows, prices and SKUs (read twice, kept when the two reads agree); `parsers/dm_text.py` then swaps in the exact name for the row's SKU (SKU and name columns line up on ~97% of pages) or the closest name line, and fills a missing SKU. `parse.py` hands it the day's text files (`parser.with_context`). Prices are OCR's, read twice (the page pass, then a digits-only pass over the price column); with the page text, the read printed on the page wins and a row with neither is skipped (the text's own price column doesn't line up with rows). `%` OCRs as `96`; availability is a fixed phrase, so every row counts as available. One synthetic national store. |
| `atanasovski` (butcher) | Google Sheet, fetched as its PDF export (`/export?format=pdf&gid=`) | The homepage's "Ценовник" button links to the sheet; `discover()` prefers a sheet link on `/` or `/ценовник/` over the "ЦЕНОВНИК" menu links to the `/ценовник/` HTML page (those come first, verified live). One synthetic "company" store. Thousands comma. Names are Latin-typed Macedonian with YUSCII punctuation stand-ins (Spar's table plus `]`/`}` = Ќ/ќ); W/Q/X left as typed. Blank availability = in stock. No category column. A non-PDF blob (sheet made private) is skipped with a warning. |
| `montenegro` | JSON API `ceni.montenegrofoods.mk` | `/api/oe` lists the 10 Gostivar stores (no coordinates); `/api/products?oe=<id>&limit=10000` gives a store in one request (`total` sets the page count; the largest store needs 2). Integer MKD prices, real Cyrillic, chain category in `opis`. Promo rows add `staraCena` (regular) and `akcijaOd`/`akcijaDo` (dd.mm.yyyy). `barkod` (~97% of rows; MK, RS, HR and EU GTINs) and `sifra` go to `price_observations.barcode`/`chain_sku`; code to name is 1:1. A store's list holds listings the chain-wide `/api/products` (no `oe`) doesn't. Also a distributor: its catalog site feeds `match_montenegro_images.py`. |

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
  models with `GET /v1beta/models` before guessing). The key goes in the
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
  may be sold by the piece). A bonus pack is its total ("500+250МЛ" = 750 ml,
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
  needle's gauge ("23G" beside ИГЛА is not 23 g). `_pack_after()` reads
  "SIZE x N" as a pack of N for grams and ml only ("15ml x 10"; "капсули x 30"
  stays a count). Buns, flatbreads, doughnuts, muffins and eclairs print the
  pack total too (`_TOTAL_WEIGHT_GOODS_RE`). On instant-coffee mixes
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
  parse gap shows up as bad gold merges.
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
chains), `cross-chain-merge` (older, single-chain only, names only, blocks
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
- **Loose goods** ("1КГ", "КГ", "REFUS" or no unit): `_size_keys()` counts an
  unbranded product with no size as 1 kg when a real 1 kg listing is beside
  it, so KAM's unit-less produce meets the others while an unbranded candle
  still meets a branded sizeless one; the multi-chain prompt tells the model
  these spellings are one product.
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
only). The merge-review page was removed 2026-09-30, so these queues have no
UI; the API (`/admin/merge-candidates`) and table are kept.

**Wrong department**: multi-chain-merge never compares across departments,
so one chain's listing in the wrong one keeps a product from ever matching.
`find_cross_department.py` (read-only; `--write` saves the full list as
JSONL) flags gold pairs with the same brand family and size, no shared
chain, different departments and names ≥ 85 alike once the leading brand
words are dropped (family members name different lines: ПОДРАВКА/ЛИНО
Ванилино). Quality check g32 counts them. They're candidates, not verdicts:
some are different products one word apart, so judge each (several
independent runs, act on agreement) before moving categories or merging.

**`quality_checks.py`**: the daily read-only report (36 checks: `c` categories,
`b` brands, `s` silver, `g` gold, `p` price links). Writes `data/logs/quality_<date>.json` and
`.md`, no LLM or network calls, read-only connection, always exits 0. Each
check reuses the pipeline's own helper; thresholds are constants at the top.
Notable: g26 compares regular (not promo) prices by `(chain, raw_string)`;
b13 flags non-spelling aliases used across 3+ brands; p32 counts zero and
placeholder prices (up to 0.11 ден: Zegin's 0.01 gifts, Zito's 0.10
vouchers), which `parse.fix_zero_price()` turns into the regular price or
drops. Real prices that low exist: Viola's per-ml/gram chemicals ("AQUA
DESTILATA 1ml" 0.02, kept), Montenegro's 0.43 cup. Don't use "under 1 ден".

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

## Images

- A gold product has several images (`gold_product_images`, by `position`);
  `gold_products.image_url` is the first one's URL. Write them only through
  `gold_images.py` (`add_gold_image`, `remove_gold_image`,
  `replace_gold_image_url`, `move_gold_images`), which keeps `image_url` in
  sync; the matchers append, they no longer overwrite. Rows from before the
  table have source `legacy`. A gold merge must call `move_gold_images`
  before deleting the merged product (images cascade on delete);
  `build_gold_products.py` merges, `dm_fix_names.py` and the API's merge do.
- Products: `match_image_search.py` / `match_gold_images.py` (translate to an
  English query -> DuckDuckGo image search -> LLM verify), then
  `detect_watermarks.py`. A wrong image is worse than none: verify by looking
  at the image, not its title. Most gold images were picked by hand.
- `download_gold_images.py` saves every gold image to
  `data/gold_product_images/<image id>.<ext>` for the move to Cloudflare R2.
  `upload_images_to_r2.py` (dry run, `--apply`, `--rewrite-urls`) sends those
  (as WebP: `products/<image id>-<hash>.webp` at 1600 px and a 320 px
  `products/<image id>-<hash>-thumb.webp`, which has no column of its own;
  the hash is of the source file) and `data/uploads/{brands,chains,products}/`
  up (the API's admin upload already copies those itself), skips keys already in the bucket, and logs every URL it
  rewrites. Needs the `CLOUDFLARE_R2_*` keys in `.env`. Keys carry a content
  fingerprint, so objects go up with `Cache-Control: public, max-age=31536000,
  immutable` and a changed image gets a new key. `--products-only` skips brands and chains. Gold
  product images point at R2 (all 307 rewritten 2026-11-12); brand and chain
  links still point at local copies. Web lists show R2 thumbnails only with
  `NEXT_PUBLIC_IMAGES_URL` (the R2 public base) in `apps/web/.env.local`. The bucket still holds
  `products/<gold id>-...` objects from earlier uploads (named by gold id,
  before images had their own ids), which nothing references. Remote brand logos (Google favicons, brand sites)
  aren't downloaded by it.
- `match_montenegro_images.py`: photos from Montenegro's distribution catalog
  (montenegrofoods.mk WordPress posts) for gold products of the brands it
  distributes; brand family + size + every title word must match. Dry run
  first; wrong pairs go in its `EXCLUDE`.
- `match_brand_website_images.py` crawls brands' own sites (JSON-LD
  products). It needed per-site work for most brands; search scales better.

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
- Image scripts don't apply the comparison scope; R2 holds the images but `--rewrite-urls` hasn't run.
- Silver isn't scheduled. Vero, KAM, Ramstore, Spar, Kipper, Stokomak,
  Atanasovski, Zito, Montenegro, Dim, Zurmarket, dm, Zegin and Eurofarm reach
  gold. Viola is in `GOLD_HOLD_CHAINS` until its silver is built and checked.
- **Store addresses**: only KAM (with coordinates), Ramstore, Vero and
  Montenegro have street addresses in `stores`; Spar and Kipper have a name
  and town, and Zito, Stokomak, Zegin, Dim, Zurmarket and Viola only branch
  names. Receipts find their store by address
  (`services/api` `matchStoreByAddress`), so these chains' receipts get a
  chain but no store. To do: read branch addresses (and coordinates) from
  each chain's own store-locator page in its adapter's `list_stores()`,
  verified live per chain.
- No price-outlier, brand-consistency or English-name audit exists for the
  silver/gold tables (the old `products`-table versions were removed).
