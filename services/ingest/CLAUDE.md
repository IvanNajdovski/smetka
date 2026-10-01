# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

See the root `CLAUDE.md` for what this product is and how this service fits
into the monorepo. This file covers `services/ingest` specifically. Keep it
updated the same way the root file asks.

## Not a pnpm workspace member

Python 3.12, managed with [uv](https://docs.astral.sh/uv/) —
`pnpm-workspace.yaml` at the repo root deliberately doesn't include
`services/ingest`. See `README.md` for setup/run commands.

## Two deliberately decoupled stages, run daily as run_daily.py

Per `docs/SCAFFOLD.md` §5:

1. **`archiver.py`** — fetch raw files from every chain, store them
   content-addressed by sha256 under `ARCHIVE_ROOT/blobs/`, write
   `ARCHIVE_ROOT/manifests/{date}.json`. **No parsing.** Wired to 8 chains
   via the `CHAINS` dict (`vero`, `kam`, `ramstore`, `kipper`, `stokomak`,
   `zito`, `zurmarket`, `dim` — `dim` also covers Spar, see the
   `adapters/ceni_zur.py` note below). Exits non-zero (after writing the
   manifest) if any chain returns zero files, so a cron failure is visible.
   Verified live: 480 Vero + 86 KAM + 37 Ramstore + 164 Kipper files
   2026-08-28 (0 errors); 2,232 Stokomak files 2026-08-29 (0 errors — this
   one straddled midnight, see "spans two manifest days" below). A target
   is normally `(label, url)` for a plain GET, but **Kipper's (and
   Zurmarket's/Dim's) price data needs a POST body** (confirmed live: an
   identical request as GET returns zero rows for Kipper — its
   admin-ajax.php DataTables endpoint only reads `$_POST`; same story for
   the `ceni_zur.py` platform's own admin-ajax endpoint) — see
   `adapters/base.py`'s 3-tuple `(label, url, post_data)` extension and
   `fetch()`'s `client.post(...) if post_data else client.get(...)`
   branch. When adding a new chain, check whether its price endpoint is a
   plain GET before assuming the 2-tuple form is enough. **Chains fetch
   concurrently** (one thread + one `httpx.Client` each, `DELAY`=1s stays
   serial only *within* a chain) — added 2026-08-29 after a fully
   sequential run across 5 chains (~3,000 requests total) took 65-75
   minutes; parallelizing across chains doesn't loosen any single site's
   rate limit, it just stops chain N+1 queueing behind chain N. See
   `archive_chain()`/`run()`'s docstrings in `archiver.py` for the full
   reasoning.
   **`discover()` doing real content-based checks (not just existence) is
   expensive — compute counts, don't probe.** First cut of
   `adapters/stokomak.py::discover()` GET-fetched every single page just to
   check for an empty-state marker, then `archiver.py` fetched every real
   page *again* right after — for ~81 stores with dozens of pages each, that
   ran for **almost an hour before it was killed for making no visible
   progress** (not hung — just genuinely that expensive by design). Fixed by
   reading each store's own "showing X of Y items" total off page 1 (one
   request per store) and computing the page count directly — discovery
   dropped to 27 seconds for all 81 stores. Compare `adapters/vero.py`, which
   gets away with real per-page HEAD probing specifically because HEAD is
   cheap and Vero 404s on a missing page — neither is true here. Check which
   category a new chain falls into before writing `discover()`, not after.
   **Chains fetch concurrently, one thread + one `httpx.Client` each** —
   within a chain, requests stay serial with `DELAY` (1s) between them, same
   politeness as always, but chain N+1 no longer waits for chain N to fully
   finish first. This used to be one client looping over all 5 chains
   back-to-back: harmless per-site, but wall-clock time was the *sum* of
   every chain's request count × DELAY — confirmed live at 65-75 minutes for
   ~3,000 requests across all 5 chains combined (Stokomak's ~2,232 alone
   dominates). Parallelizing across chains doesn't loosen the per-site rate
   limit at all, it just stops chains queueing behind each other — wall-clock
   time drops to roughly the slowest single chain instead of the sum of all
   five. `archive_chain(name, discover)` is the per-chain worker function;
   `run()` fans it out via `ThreadPoolExecutor(max_workers=len(CHAINS))` and
   only `print()`s from the main thread (via `as_completed`) to avoid
   interleaved output from 5 threads printing at once. `store_blob()`'s
   check-then-write is technically racy under concurrent calls, but only
   matters if two *different* chains publish byte-identical content at the
   same instant — same digest either way, so a lost race just means a
   harmless duplicate write, not corruption.
2. **`parse.py`** — read blobs (via that day's manifest), produce
   `price_observations` rows (`product_id` left `NULL` — matching is
   separate, later), write to Postgres via `parsers/vero.py`/`parsers/kam.py`/
   `parsers/ramstore.py`/`parsers/kipper.py`. Idempotent and re-runnable over
   any date range (`ON CONFLICT (store_id, raw_string, observed_on) DO
   UPDATE`, `product_id` excluded from
   the update so a re-parse never clobbers a match). **Bulk-loaded, not
   row-by-row**: a naive per-row `INSERT` was still running after several
   minutes on one day's archive (~373k rows across both chains) — every
   chain/day batch goes through a temporary staging table via `COPY`, then one
   upsert statement. Even so, a full day currently takes ~14-15 minutes,
   almost entirely CPU-bound in `pdfplumber` table extraction across KAM's 86
   PDFs x 162 pages each (`user` time ≈ `real` time — not a DB or I/O
   bottleneck, so batching further on the write side won't help; the fix if
   this ever needs to be faster is parallelizing across stores, not touched
   yet). **`price_observations.store_id` is `NOT NULL`** — a store not yet in
   `stores` is skipped with a warning, not silently dropped, but nothing gets
   written for it (see `seed_stores.py` below for why this matters more than
   it sounds like it should). **`run()` commits after every chain/day's
   `upsert_batch()` call, not once at the end of the whole date range** — a
   real bug found live 2026-08-30: it originally opened one connection for
   the entire `run(start, end)` call and only committed once, at the very
   end, after every chain across every day finished. A real 2-day/8-chain
   re-parse (~9,900 archived files) ran for ~30 minutes with rows fully
   invisible to any other connection the whole time (nothing to query, so
   nothing to confirm or snapshot, and a crash near the end would have lost
   the entire run) — fixed by moving `conn.commit()` inside `parse_day()`'s
   per-chain loop, right after `upsert_batch()`. See root `CLAUDE.md`'s
   "Database snapshots — write, confirm, back up" section — incremental
   commits are what make that policy possible for a run this size.
3. **`run_daily.py`** — the actual job cron/DSM Task Scheduler should call:
   `archiver.py` → `seed_stores.py` → `parse.py` (today only) →
   `match.apply_known_aliases()`, in that order. Each step is also runnable
   standalone. See "seed_stores.py runs daily, not once" below for why step
   2 has to precede step 3 every single day, not just at initial setup.
   **The final `apply_known_aliases()` step matters for a real reason, not
   a hygiene nicety**: `product_aliases` is keyed by `(chain_id,
   raw_string)` with no date, and `write_alias()`/`reresolve_alias()` (the
   only two places that ever set `price_observations.product_id`) only
   update the rows that exist *at the moment an alias is written*.
   `unaliased_strings()` explicitly excludes any `(chain, raw_string)` pair
   already in `product_aliases` — so a *later* day's freshly-parsed row for
   a chain/raw_string that was matched on some *earlier* day would
   otherwise sit at `product_id = NULL` forever: never revisited by the
   matching pipeline (already "resolved" by `unaliased_strings()`'s
   definition), never linked to its actual product. Confirmed live
   2026-08-31 by tracing through exactly this question and reproducing it
   with a synthetic future-dated row (0 real rows affected yet in this
   environment — there's only been one archived batch so far — but the gap
   is real and would start silently losing coverage the moment a second
   day's `parse.py` run happens without this). `apply_known_aliases()`
   (`match.py`) is one cheap indexed `UPDATE ... FROM product_aliases JOIN
   stores`, safe to run unconditionally every day regardless of whether
   `llm_match.py` also ran.

## Adapters contain no business logic

`adapters/base.py` documents the contract: `discover(client: httpx.Client)
-> list[Target]`, `Target` = `(label, url)` for a plain GET or `(label, url,
post_data)` for a POST (only `kipper.py` needs the latter — see the archiver
section above). Fetching, retrying, and storage all live in `archiver.py`;
parsing a blob into rows lives in `parse.py`. An adapter should never grow a
`fetch`/`save`/`parse` method of its own — if you're tempted to add one,
that logic belongs in the shared file instead, one level up. **Four chains
in, four different formats** — don't assume a fifth will resemble any of
these; verify live before writing anything, the way every one of these was.

- `adapters/vero.py` — static HTML, discovers store ids from `index.html`
  then walks `{store}_{page}.html` until a 404.
- `adapters/kam.py` — dated PDFs at `{YYYY}/{MM}/{DD}/{store}.pdf`. **Not**
  discovered by probing a numeric store-id range (KAM's ~86 store ids aren't
  a dense sequence — observed ids include 40, 46, 73) — the real store
  roster and each store's exact current-day file path come from a JSON API,
  `POST https://kam.com.mk/ShopsWeb/LoadShopList` (no auth, verified live
  2026-08-28), which `discover()` calls directly. That response also carries
  each store's Name/Address/City/Coordinates — not persisted anywhere by
  this adapter (`discover()` only returns fetch targets, per the contract
  above), but worth remembering when the manual price-list-id ->
  physical-store cross-referencing in `docs/SPEC.md` §5 gets built; KAM may
  turn out to need much less manual work than Vero there. `discover()` takes
  an extra optional `for_date` (unlike `vero.py`) specifically so backfilling
  (see below) can call it per-day without re-deriving the store list —
  `archiver.py`'s generic `discover(client)` call still works since
  `for_date` defaults to today (in which case it trusts the API's own file
  listing exactly, rather than reconstructing a path).
- `adapters/ramstore.py` — one giant unpaginated price-list HTML page per
  store (no probing, no API), store roster scraped from a static
  `/marketet/` listing page. 36 stores, one store alone had 16,745 products
  — verify with `pandas.read_html`'s row count before assuming a page is
  small enough to eyeball.
- `adapters/kipper.py` — store roster from paginating `/marketet/{n}/`
  (plain GET, not the "Load More" button's own AJAX call — that page-numbered
  URL is what the button wraps client-side, and fetching it directly needs
  no JS). **Verify pagination stability by continuing past where it looks
  done**: an in-browser "Load More" click-loop that stopped growing for 2
  consecutive clicks reported 150 stores; directly paginating and checking 5
  extra empty pages past the last new one found the real, stable count is
  164 — the browser test's stability threshold was too short. Each listing
  card's `<article class="... post-{ID} ...">` class carries the WordPress
  post id `get_products_data` needs, so no per-store page visit is required
  for discovery — but that also means **no street address is available**
  (see `kipper.list_stores()`'s docstring for why the obvious fallbacks —
  visiting all 164 store pages, or the site's own `/wp-json/wp/v2/posts`
  REST API — both turned out worse than just accepting the gap for now).
- `adapters/stokomak.py` — **not hosted on stokomak.com.mk at all.** That
  site just iframes `stokomak.proverkanaceni.mk`, a separate third-party
  price-check platform. The hunch this file used to record here — check
  whether other chains share this vendor before a from-scratch
  investigation — paid off: **`adapters/zito.py` confirmed live 2026-08-29
  that Zito is the same vendor**, `zito.proverkanaceni.mk`, byte-for-byte
  identical mechanism. Store roster from a `<select name="org">` (ids not
  dense — jumps 14 -> 16, no address available, same gap as `kipper.py`).
  Price data is a paginated HTML table capped at 100 items/page
  server-side (unlike Kipper, an oversized `perPage` doesn't return
  everything at once) — see the archiver section above for why
  `discover()` computes the page count from page 1's "showing X of Y" text
  instead of probing.
- `adapters/zito.py` — same `proverkanaceni.mk` platform as Stokomak, just
  `zito.proverkanaceni.mk`. Genuinely trivial: reuses
  `adapters/stokomak.py`'s `list_stores()`/`discover()` via a `base`
  parameter rather than duplicating them — there's no Zito-specific code.
  90 real stores. One live-verified surprise: Zito's catalog includes
  non-grocery items (apparel, e.g. "МАИЦА М НА КРАТОК РАКАВ" — a t-shirt) —
  Zito Group evidently runs a broader retail format than pure groceries;
  archived and stored the same as everything else, no special-casing.
- `adapters/ceni_zur.py` — shared platform for **Zurmarket and Dim**
  (`ceni.zur.mk`, WordPress/Elementor — a different vendor from
  `proverkanaceni.mk`, confirmed by comparing mechanisms live). Spar is
  NOT on this platform — see `adapters/spar.py` below; this file used to
  wrongly claim Spar had no separate chain, corrected 2026-09-01.
  Zurmarket is hosted at the platform's own site root; Dim at `/dim/`, but
  the WordPress admin-ajax endpoint itself is always at the site root
  regardless of which chain's page the `org` list came from (confirmed:
  POSTing to `/dim/wp-admin/admin-ajax.php` 404s). Each chain has its own
  ajax `action` name — `load_prices_data` (Zurmarket), `load_dimceni_prices_data`
  (Dim) — confirmed live rather than assumed; a guessed
  `load_zurceni_prices_data` pattern returned bare `"0"`, WordPress's
  no-matching-hook response, so a new chain on this platform needs its
  real `action` string pulled from its own embed page, not guessed by
  pattern. Response is `{"success": true, "data": {"html": "<tr>...",
  "total_pages": N}}` — `total_pages` is handed over directly (no
  page-1-text-parsing needed the way Stokomak/Zito need), but a
  suspiciously huge page count almost certainly means the `limit` param
  wasn't actually sent/respected in that request, not a real catalog size
  (confirmed live: `limit=5` on the same store reported 1,177 pages,
  `limit=100` reported 59 — same ~5,900-item total either way). The row
  HTML itself has **no reliable `is_promo` signal** — the "Вид на
  продажно поттикнување" label reads "Промоција" on every sampled row,
  including ones where the "discount" was negative (current price higher
  than regular price) — `parsers/ceni_zur.py` derives `is_promo` from
  `price < regular_price` instead of trusting that label. `promo_start` is
  never present on this platform (checked 100+ real rows across both
  chains and multiple stores/searches) — that's the real shape of the
  data, not a parsing gap. **Comma is a thousands separator here, not a
  Macedonian-style decimal comma** — confirmed live the hard way (a real
  parse.py run crashed on `"2,900.00"`, a genuine unit price for a 3g
  superglue tube's per-100g equivalent, because `_num()` blindly did
  `.replace(",", ".")` the way every other chain's numbers need, producing
  the invalid `"2.900.00"`). Fixed by stripping commas outright instead of
  converting them to decimal points. Every other chain in this repo really
  does use comma-as-decimal (verified originally for KAM/Stokomak) — this
  platform is the one exception found so far, so check a new chain's own
  number format live rather than assuming it matches.
- `adapters/spar.py` — a real, live, completely separate JSON API
  (`api.prod.spar.mk`), confirmed 2026-09-01 — NOT the same data source as
  Dim, despite spar.mk's marketing site redirecting to dim.mk in a browser
  (that redirect is real, but only for the marketing site; the actual
  product/price backend is a distinct, actively maintained Laravel-shaped
  JSON API with its own 58 stores, confirmed to share zero store names
  with `dim`). Discovered via a URL the user found and pasted, not by this
  codebase's own search. `GET {API}/pricelists-web` lists every store
  directly (id/name/city/products_count), no HTML scraping needed;
  `GET {API}/pricelists-web/{store_id}/products?page=&per_page=` is plain
  GET/JSON with Laravel-style pagination (`meta.last_page`), `PER_PAGE=500`
  confirmed as the real server max. **`name` is YUSCII-encoded, not real
  UTF-8 Cyrillic** (7-bit ASCII substitution, e.g. `^ORAPI MA[KI` =
  `ЧОРАПИ МАШКИ`) — decoded via `_YUSCII_TABLE` in `parsers/spar.py`, not
  here (adapters do no parsing). `category` is machine-translated into
  broken English/Albanian nonsense, useless as a category signal —
  `parsers/spar.py` doesn't pass it through as `description`. No
  server-side `available` filter works (`?available=1` silently ignored),
  so availability filtering happens client-side in `parsers/spar.py`.
  First full archive run: 8,633 files, 8,633 new, 15 errors (0.17%, all
  one store's later pages shifting mid-run on a ~2.5-hour archive — not a
  code bug).
- `adapters/viola.py` — a pharmacy chain, and a THIRD chain confirmed live
  2026-09-18 on the same `proverkanaceni.mk` platform as Stokomak/Zito
  (found via Viola's own site linking out to `viola.proverkanaceni.mk` as
  its "Проверка на цени"/price-check page — the same national
  price-transparency law applies to pharmacies too, see root `CLAUDE.md`'s
  "What this is"). Reuses `adapters/stokomak.py`'s `list_stores()`/
  `discover()` via the `base` parameter, zero new adapter logic, same as
  `adapters/zito.py`. 15 real stores, org ids a dense 1..15 sequence
  (unlike Stokomak/Zito's sparse ids). `parsers/viola.py` reuses
  `parsers/stokomak.py`'s `parse()` directly — verified live against a
  real store's page 1 (42 available + 58 unavailable rows parsed
  correctly from a single real request).
- `adapters/zegin.py` — a pharmacy chain, per-branch PDF price lists on a
  Drupal site, confirmed live 2026-09-18 (this is the "Zegin confirmed
  live" reference root `CLAUDE.md`'s "What this is" section already
  pointed at, now actually built). Two listing pages carry the full
  national roster between them — `/mk/apteki-vo-skopje` (Skopje
  branches) and `/mk/apteki-niz-makedonija` (every other city), zero
  overlap — 78 real branch PDFs combined, each linked as
  `/sites/default/files/pricelists/{store_id}_{BRANCH_NAME}.pdf`, which
  doubles as a free, real external_id+name pair for `list_stores()` — no
  separate store roster API/page needed. The site's own `/mk/cenovnici`
  page additionally links two non-branch price lists ("Zegin Online",
  "K-beauty") — deliberately NOT included, since neither maps to a real
  physical store and `price_observations.store_id` is `NOT NULL`, so
  they'd just be archived and never parsed.

  **PDF table extraction via pdfplumber, same technique as
  `parsers/kam.py`, but real, confirmed format differences** (verified
  against a real 1.55MB/91-page branch PDF, 5,910 rows, 417 real promos):
  the 2-row header ("Назив на стока-производ" / "Попуст (%)" etc.) only
  appears on SOME pages, not every page the way KAM's repeats on all 162
  — handled by skipping on content match rather than assuming a fixed
  repeat pattern, so it works either way. Promo period is
  "dd/mm/yyyy до dd/mm/yyyy" (slash-separated), NOT KAM's
  "dd.mm.yyyy до dd.mm.yyyy" (dot-separated). Discount is a bare "15%" in
  its own cell, not KAM's "Попуст: 15%" text merged into the promo-price
  cell. Availability is "ДА" (all-caps), not KAM's "Да". No "100 гр = X"
  unit-price prefix to strip — the cell is already a plain number.
  **Real, unexplained data quirk, not a parsing bug**: some real promo
  rows have `promo_start` printed AFTER `promo_end` in the source PDF
  itself (e.g. "01/10/2026 до 06/09/2026") — parsed exactly as printed
  rather than guessed-and-swapped, consistent across every sample
  checked; flagged here rather than silently "corrected" one way or the
  other.
- `adapters/eurofarm.py` — a pharmacy chain, and a real pivot from the
  Zegin/Viola pattern: `eurofarm.com.mk` (the name in root `CLAUDE.md`'s
  "not yet investigated" list) turned out to be Eurofarm's corporate
  brand-portfolio site, not retail — the real retail domain is
  `aptekieurofarm.com.mk` (122 physical pharmacies, found via a web
  search after the corporate site's sitemap came up empty of anything
  pricing-related). That real retail site has **no discoverable
  per-branch price-disclosure page at all** (checked its sitemap and
  footer directly) — a real possible compliance gap on their end, not
  something to fake a workaround for.

  Found instead: `e-eurofarmapteka.mk`, a separate online-storefront
  subdomain with a genuine custom AJAX JSON API (`akcija.php`, action
  `osveziProizvodi`) — traced live 2026-09-18 through the site's own JS
  (`js/classes/proizvodi.js` + `js/app.js`'s `ajaxRequest` helper, whose
  `pustiBaranje()` reveals the real POST shape: form-encoded, a single
  `data` field whose VALUE is a JSON string, not a JSON request body
  directly — `{"akcija": "osveziProizvodi", "stranica": N, "limit": 100}`).
  Server caps `limit` at 100 regardless of what's requested (confirmed
  live: 500/1000/5000 all returned exactly 100) — 24 pages, 2,344 real
  products. Richer per-item data than any other chain here: brand
  (`brend_ime`) and category (`kategorija_ime`) come pre-resolved from
  the source, not raw text needing later LLM classification.

  **This is a single online storefront, not per-branch pricing** —
  captured as ONE synthetic "online" store (`list_stores()` returns
  exactly one row) rather than pretending it maps to real branches, at
  the user's own explicit decision after this tradeoff was surfaced —
  same shape as dm.hr/dm.mk's one uniform national price regardless of
  branch, just via a live API instead of a static file.

  **Real pricing-field quirk confirmed live**: `acena` (action/discount
  price) is 0 for the vast majority of items regardless of the
  `promocija`/`vo_popust` flags — neither flag reliably indicates an
  active discount (`vo_popust` is true on ~94% of a real sample,
  `promocija` doesn't correlate with `acena` being set either). The only
  reliable signal is `acena > 0 and acena < cena`, confirmed against real
  discounted rows. No promo start/end dates exposed by this API at all.
  `kategorija_ime` sometimes concatenates two category names with no
  separator (e.g. "Дигестивен трактГасови и Грчеви...") — confirmed
  present in the raw source JSON itself, stored as-is.
- `adapters/dm_mk.py` + `parsers/dm_mk.py` — dm.mk (German drugstore
  chain), the first source in this pipeline with no machine-readable
  text at all: price disclosure is a Publitas digital flipbook
  (`view.publitas.com`), each category a sequence of rendered,
  image-only pages. Investigated once already this session and initially
  deferred (an LLM vision call seemed like the only option); revisited
  at the user's own request, specifically **without relying on an LLM**
  — built as local OCR instead (`pytesseract` + the system `tesseract-ocr`
  package with `mkd`/`srp` language data, installed via `sudo apt-get
  install tesseract-ocr tesseract-ocr-mkd tesseract-ocr-srp` — no
  network call, no quota, runs entirely offline).

  **Discovery, confirmed live 2026-09-18**: 14 real categories (scraped
  once from dm.mk's own `/pretstavuvanje-na-ceni-2858352` page, hardcoded
  in `adapters/dm_mk.py` — this list changes rarely and scraping it needs
  a third domain beyond Publitas). Publitas's `spreads.json?version=X&page=1`
  endpoint returns **every page's real, directly-fetchable (no signing,
  no session) image URL for the whole category in ONE response** — `page`
  is a required query param but NOT real pagination (`page=0`/`page=2`
  both 400 "Invalid page"; `page=1` always returns the complete array
  regardless of the category's real page count). The `version` value
  looks edition-specific (a 40-char hex-like string) but is confirmed
  live to be reusable across every edition on the account. Found by
  watching real network requests while paging through a category in a
  live browser — the `og:image` meta tag's own signed
  `view-private.publitas.com` URL (found first) needs session/signing
  params and just hangs on a bare request; `spreads.json` doesn't. 233
  total real pages across all 14 categories.

  **OCR column-reconstruction, not just text extraction** — the real
  engineering problem here isn't reading the text (`pytesseract`'s plain
  `image_to_string` already gets most of it right), it's knowing which
  price belongs to which product. `parsers/dm_mk.py` uses
  `pytesseract.image_to_data()` for per-word bounding boxes, buckets
  words into table columns by x-position, and groups them into rows by
  y-position. **Column boundaries were found by clustering real word
  x-positions across hundreds of real data-row tokens, not from the
  header row's own label positions** — confirmed live the header labels
  don't reliably predict where data cells start (e.g. "ДОСТАПНОСТ" sits
  at x=1215, but the real availability text starts anywhere from
  x=900-990 depending on how long the preceding unit-price value is).
  `unit_price` and `availability` share one wide bucket with no reliable
  x-gap between them, split by CONTENT instead — the first token
  containing "сите" or "дроге" marks the boundary.

  **Price OCR (2026-09-30)**: the thousands comma is sometimes read as a
  period ("2.999" for 2,999 — Oral-B stored as 3.00 den). `_num()` now
  treats a 3-digit group after a period as thousands, and the archive was
  re-parsed. A few prices are misread beyond recovery: Beauty of Joseon
  1.50 against a 2998/100ml unit price, Aroksol 1.00. Before dm joins
  gold, sanity-check price against unit price and drop an obvious misread
  rather than trusting it. (KAM had the same thousands bug in plain text:
  "1.199ден." = 1199; fixed in `parsers/kam.py` and re-parsed.)

  **Real OCR quirks confirmed live**: `%` is consistently misread as the
  literal digits `96` (e.g. "Попуст: 30 96" for "30%") — matched
  explicitly rather than trying to retrain Tesseract. SKU/name cells
  often pick up a stray leading `(`/`|` (a misread cell-border line) —
  stripped. **Most notably**: the "во сите dm дрогерии" availability
  phrase itself sometimes OCRs into something unrecognizable (a real
  example reduced to just "Мак") — checked across 150+ real rows
  spanning two different categories and never once found a genuine "NOT
  available" row, meaning this column looks like a fixed legal-disclosure
  phrase rather than real per-row stock data (unlike every other chain's
  own availability column). Gating a row on this OCR-fragile phrase being
  legible would silently drop real, correctly-priced rows exactly when
  OCR struggles most — so this parser trusts any row with a real name +
  price instead, `unavailable_count` is always 0.

  Verified live against two real pages from two different categories
  (73 and 53 real rows extracted, including real promo rows with correct
  regular/discounted prices and discount percentages) before trusting
  the column-boundary logic generalizes beyond the first page it was
  tuned against.

## Manifests are per-day; a run spanning midnight writes two

`archiver.TODAY` is `date.today()` evaluated once at process start, not
re-checked per chain. A single `archiver.py` run started before midnight and
still running after it keeps writing to the *original* day's manifest (correct
— that's still one coherent run), but two *separate* invocations that happen
to straddle midnight (e.g. testing one chain at a time interactively, the way
Stokomak's ~40-minute archive did) land in two different manifest files. Nothing
to fix — `parse.py` operates per-date already — just don't be surprised that
`data/archive/manifests/` has more date files than you have distinct "days"
of actual daily-cron runs.

**Real, separate bug found and fixed live 2026-09-18: two archiver.py
processes running CONCURRENTLY for the SAME day (not spanning midnight —
just overlapping in time) could silently lose one chain's manifest entry
entirely.** The merge logic used to read the manifest once at process
start, keep it in memory for the whole run, and write it back once at
the end — fine for the documented sequential-re-run case, but a real
race under real concurrent usage: running Viola+Zegin+Eurofarm's
archiver (a ~50-minute run, Viola's own pagination is large) at the same
time as a separate scoped dm_mk archiver run, the SHORTER dm_mk run
finished and wrote its entry first, but when the LONGER run finished
afterward it wrote back its own stale in-memory snapshot (taken before
dm_mk's entry existed), silently erasing it — confirmed live, `dm_mk`
vanished from that day's manifest, and a re-parse against it produced
zero rows with no error. Fixed by only collecting each run's OWN chain
results in memory, then re-reading the manifest fresh under an `fcntl`
exclusive lock immediately before merging and writing — the lock is
only held for that brief read-merge-write, not the whole archive run,
so overlapping chain-scoped runs are now genuinely safe to run at the
same time, not just sequentially.

## KAM backfill

The price-list mandate took effect 2025-04-18. `LoadShopList` only reflects
*today's* file per store, but the dated-PDF path itself is directly fetchable
by plain GET regardless of date (verified) — so backfilling means calling
`kam.discover(client)` once to get today's store id list, then reusing those
same ids via `kam.discover(client, for_date=...)` over the historical date
range, rather than re-querying the API per day. A store added or removed
since 2025-04-18 won't be caught by today's roster — acceptable for now, but
worth flagging if backfilled counts look short for early dates. This hasn't
been done yet (see root `CLAUDE.md`'s Build order §0); when it is, drive it
through `archiver.py`'s `store_blob` (don't write a separate one-off script)
so the same content-addressed dedup applies.

## seed_stores.py runs daily, not once

Populates `chains`/`stores` — the docs/SPEC.md §5 cross-referencing step.
Safe to re-run: upserts on `chains.slug` and `stores.(chain_id, external_id)`,
verified idempotent *and* verified to actually insert a genuinely new
external_id correctly (not just update existing rows — tested by faking a
"new" store and confirming it inserts as a fresh row rather than erroring or
being silently skipped). Unlike `archiver.py`, this writes directly to
Postgres (`db.py`, a thin `psycopg` wrapper reading `DATABASE_URL` from
`.env` — same fail-loudly-if-missing approach as `services/api`'s
`DrizzleProvider`).

**Runs every day as part of `run_daily.py`, before `parse.py`** — not a
one-time setup step. Reasoning: `archiver.py` already discovers new stores on
its own each run (no hardcoded list), but `parse.py` can only resolve a
store's `external_id` against what's already in the `stores` table — a store
a chain added today would archive fine but get silently skipped by `parse.py`
until something re-runs `seed_stores.py`. Reseeding daily costs almost
nothing (a couple of API/HTML calls, seconds) and closes that gap entirely
instead of depending on someone noticing.

**Never auto-deletes a store that disappears from a chain's live listing** —
verified: renaming a store's `external_id` locally (simulating "this store no
longer appears under its old id"), re-running `seed_stores.py` correctly
inserts a *new* row for the id that's still live, while the renamed/stale row
is left completely untouched. This is deliberate, not a gap: `stores.id` is
referenced by historical `price_observations`/`receipts`, so auto-deleting a
closed store would orphan or block deletion of real history via the FK. A
genuinely closed store just accumulates no new `price_observations` after
its last archived day — that's the correct signal, not a row that needs
removing.

Deliberately doesn't reuse `adapters/*.discover()` (that's scoped to
"URLs to archive", a different job) — instead each adapter exposes a second,
narrower function for this: `vero.list_stores(client)` (scrapes
name/address/city out of `index.html`'s HTML structure, since Vero's site has
no API) and `kam.list_shops(client)` (the raw `LoadShopList` JSON, which
`discover()` also calls internally). Verified live 2026-08-28: 17 Vero
stores (3 of which are branded "Џамбо", not "Vero" — same portal, folded into
the `vero` chain for now rather than split out) with no coordinates (Vero's
site doesn't provide any — geocoding, `stores.geocodeConfidence`, is separate
future work per docs/SPEC.md §5); 86 KAM stores, all with real
`City`/`Coordinates` straight from the API — so KAM needed none of the manual
cross-referencing work docs/SPEC.md §5 warns about, only Vero does.

## RS ingest (Serbia) — done at full scale, 2026-08-30

`rs_fetch.py` (bulk pull from data.gov.rs's uData API, real org slugs
already verified live) + `parse_rs.py` (idempotent, staging-table upsert
into `rs_price_observations` — see `services/api`'s schema) ran for real
against all 29 known orgs. **Genuinely separate table from the MK
tables** — no FK, no shared `country` column, a deliberate decision (see
root `CLAUDE.md`). Real findings that contradicted the original planning
brief, confirmed live rather than assumed:
- **Encoding is UTF-16 with a BOM**, not UTF-8 — sniffed per file in
  `parse_rs.py` (`sniff_encoding()`), not hardcoded. Use the *generic*
  `"utf-16"` codec, not `"utf-16-le"`/`"utf-16-be"`: the generic codec
  auto-detects byte order from the BOM *and* strips it during decode, which
  the explicit variants don't — confirmed live the hard way, decoding with
  `"utf-16-le"` left a literal `﻿` glued to the first header
  (`"﻿KATEGORIJA"`), silently breaking every `"kategorija"` lookup
  (every row's `category` column came out `None` for an entire run before
  this was caught and fixed).
- **Decimal separator is a period**, not a Macedonian-style decimal comma.
- **No store/outlet granularity exists at all** — RS's portal publishes at
  trader+format level (`Naziv trgovca - formata`, a price-list tier label
  like "IDEA MARKETI _ Cenovnik I0"), not per physical store. This is why
  `rs_price_observations` has no store FK, unlike MK's `stores`-linked
  `price_observations`.
- **Real EAN barcodes, 100% coverage** confirmed across 100,000+ real IDEA
  rows — a genuine, always-present, exact-match product identifier MK
  never had (MK matching only has free-text `raw_string`).
- **Each file is a multi-month weekly time series, not a current-price
  snapshot** — the same barcode+trader_format repeats once per
  `Datum cenovnika` (price-list date), ~22 weeks deep in IDEA's file alone
  (2025-10-13 through 2026-03-09+). `parse_file()`'s identity key
  deliberately excludes `price_list_date`, so "last occurrence wins"
  (rows are in chronological order) keeps only the *latest* week's price
  as this day's observation — correct for "what does this cost now," but
  it means every parse run silently discards ~97% of each file's rows: the
  price *history* these orgs already publish for free isn't being stored,
  just the current snapshot. Not changed (would need `price_list_date` in
  the identity key and a real decision about how much history to keep) —
  flagged here as a real, easy future win, not a bug.
- **`parse_file()` must stream, not load-whole-file-into-memory** — the
  original `gzip.decompress()` → `.decode()` → `.splitlines()` →
  `"\n".join()` → `io.StringIO()` chain held 3-4 full copies of the
  decompressed file in memory simultaneously. IDEA's file alone (98MB
  compressed → ~935MB decompressed, 3.27M lines) peaked at **7.15GB RSS**,
  taking the host down to ~1GB free RAM with swap nearly exhausted before
  the run happened to finish before an OOM. Fixed by decoding straight off
  the gzip stream via `io.TextIOWrapper(gzip.GzipFile(path), ...)`, so
  `csv.DictReader` pulls one line at a time — verified same file, same
  output, peak RSS dropped to **172MB** (~41x). `_sniff()` peeks at a
  small decompressed prefix (64KB) for encoding/delimiter detection rather
  than decompressing the whole file just for that.
- **Files vary hugely in size, largest wasn't obvious in advance** —
  `prima-nova-doo` turned out to be the single largest file (1.57GB
  downloaded, 279,169 rows), bigger than IDEA or Gomex. Don't assume the
  "big" orgs are the well-known chain names.

**Final real numbers, full 29-org run**: `rs_fetch.py` — 38 new files, 3
unchanged (conditional-GET skip), 4.99GB downloaded, 0 errors;
`dm-drogerie-markt` confirmed still registered-but-not-publishing (no
datasets at all) **as of this 2026-08-30 run — no longer true**: a later
`run_rs_daily.py` run on 2026-09-01 confirmed DM had started publishing
real data (16,055 rows) — all 29 orgs have real datasets as of that date.
`parse_rs.py` — **1,190,556 rows across 24 traders**,
745MB on disk compressed. **4 orgs skipped as non-conforming, not
errors** — `bb-trade-doo`, `ros-produkt-servis`, `qvattro-company` (both
its files), and `fitco-doo` don't match the required header schema (e.g.
`"bar kod proizvoda"` instead of `"barkod proizvoda"`,
`"maloprodajni objekat"` instead of the trader-format column;
`qvattro-company`'s file looks genuinely malformed — `\x00` bytes in the
header). This is the existing header-validation guard (`_REQUIRED_HEADERS`)
working as designed — real data-quality variance across 28 independently-
run orgs, not a parser bug. Top traders by volume: Gomex (350,497), Prima
Nova (279,169), Univerexport (115,176), IDEA (111,715), Tekijanka (76,140).

Auxiliary files (store lists, secondary-barcode maps like VUM's
`sekundarni-barkodovi.xls`) still deliberately deferred per the original
brief's own build order. Not wired into `run_daily.py` — this is a bulk
portal pull, not a daily scrape racing a same-day publication window the
way MK's `archiver.py` is, so it runs on its own schedule, invoked
manually/by its own cron entry.

**Deferred idea, real, now only blocked on one of its two original
prerequisites**: RS's barcodes could enrich MK's `products` with a real
EAN identity MK has never had (the two markets often carry the same
international/regional brands — Nescafé, Coca-Cola, etc.), by matching
MK's canonical `products.canonicalName` against a distinct
`barcode -> product_name` catalog built from `rs_price_observations`,
reusing the same block-based LLM clustering `llm_match.py` already proved
out for MK-internal matching.
1. ~~RS itself needs real ingested data~~ — **done**, see above.
2. MK's own `products` table still needs to actually contain the real MK
   catalog (matching against canonical products, not raw unaliased
   strings, to avoid re-matching the same physical product once per
   chain's wording) — the full-corpus `llm_match.py` run is in progress
   (see the `llm_match.py` section below for real numbers), gated on
   Gemini free-tier daily quota, not yet complete.
Cross-script matching (MK's Macedonian Cyrillic canonical names vs. RS's
mixed Serbian Latin/Cyrillic branding) will also likely need its own
verification pass once attempted — don't assume the MK-internal matching
prompt/approach transfers cleanly without checking real examples first,
same "verify before building" rule this whole file otherwise follows.

**Real, confirmed data-quality bug found AND fixed live 2026-09-01**,
running `run_rs_daily.py` for the first time (a second, later run than the
original 2026-08-30 pull). `rs_price_observations`' unique index was
`(trader, traderFormat, barcode, productName, observedOn)` — it included
`productName`. But `parse_file()`'s in-memory "last occurrence wins" dedup
(this file's own RS section above) is keyed WITHOUT `priceListDate`,
deliberately, to collapse a file's ~22 weekly repeats down to one row per
identity. The gap: if two separate `parse_rs.py` runs each picked their
own "latest" row for the same (trader, format, barcode) and that row's
`productName` (or implicitly `priceListDate`) differed even slightly
between runs, the DB's unique index treated it as a genuinely NEW row
rather than overwriting the old one — `ON CONFLICT DO UPDATE` only fires
when the full unique-index tuple matches exactly. Confirmed live: barcode
`4260418930436` at `gomex-doo`/`Gomex_AH` had 4 rows, identical
`observedOn`, 4 different `priceListDate` values — proof this had
happened across multiple historical runs already. 195,159 excess rows
found and deleted.

**Fix, part 1**: dropped `productName` from the unique index (now
`trader`/`traderFormat`/`barcode`/`observedOn`, matching the in-memory
dedup key exactly), migration `0011_classy_vertigo.sql`; updated
`parse_rs.py`'s `ON CONFLICT` target and `parse_file()`'s in-memory dict
key to match, and moved `product_name` into the `UPDATE SET` list (no
longer part of the identity, but still needs to track the latest value).

**Fix, part 2 — a second real bug found testing part 1**: a live re-run
after the fix still crashed with `ON CONFLICT DO UPDATE command cannot
affect row a second time` (the in-memory dict key change fixed the
DB-index mismatch but a per-batch collision remained), and once past that,
a live re-parse immediately re-accumulated **49,317 fresh duplicates** —
all of them on rows with a **null `traderFormat`** (real traders:
`domaca-trgovina-doo`, `bb-trade-doo`, `lidl`, and others — 113,266 rows
total have a null `traderFormat`). Root cause: Postgres never treats two
NULLs as equal in a plain unique index, so any trader whose file has a
null `traderFormat` bypassed uniqueness entirely regardless of fix 1.
Fixed by wrapping `traderFormat` and `barcode` (also nullable, ~2,700 rows)
in `COALESCE(..., '')` in the index definition (an expression index, via
Drizzle's `sql\`coalesce(...)\`` support in `.on()` — migration
`0012_right_amazoness.sql`) and matching `parse_rs.py`'s `ON CONFLICT`
target to the identical expression.

**Both fixes verified live, not just applied**: cleaned up all existing
duplicates (245,229 rows total across both passes), then ran `parse_rs.py`
against the SAME already-downloaded files twice more — first re-run
confirmed no crash but caught the null-`traderFormat` gap (count grew,
duplicates reappeared); after fix 2, a second re-run held the row count
**exactly flat** (3,276,911 → 3,276,911) with zero duplicate groups
remaining under the correct NULL-safe grouping. `rs_price_observations`
row counts are now trustworthy as "distinct real observations" again —
this was the standard this whole file otherwise holds every other
component to, restored here after being caught live rather than assumed.

## HR ingest (Croatia) — done at real scale, 2026-09-03

`hr_fetch.py` + `parse_hr.py`, a third genuinely separate country
(`hr_price_observations`, no FK/shared column with MK or RS — same
per-country-table decision as RS, see root `CLAUDE.md`). Unlike RS, HR has
its own per-store daily price-list LAW (NN 75/2025, "Odluka o objavi
cjenika...", effective 2026-05-15) — the same "Israeli model" mechanism
MK's own law uses, just newer — so this is structurally closer to
`archiver.py` (per-chain scraping, no central portal) than `rs_fetch.py`
(one bulk API). Discovered and verified live 2026-09-03, real requests
against real sites — not assumed from the law text.

**All three chains confirmed to publish real `brand` AND `barcode` on the
vast majority of rows** — the single biggest difference from both other
countries: RS has real barcodes but often garbage brand data (Lidl RS:
literally the placeholder word "Brend" on every row, not an actual brand);
MK has neither field in its source data at all. HR's law mandates both as
required fields, and it shows: **98.0%/97.3%** brand/barcode coverage on
Konzum, **100%/100%** on dm.hr, **66.7%/98.7%** on Lidl HR (its lower brand
coverage matches a real gap seen live — a plain "Nestle Nesquik" row with
brand left blank despite the brand being right there in the name).

**Konzum** — `https://www.konzum.hr/cjenici`, one CSV per store, listed
directly on the page (server-rendered, no JS needed), 50/page. Every entry
on a given day is that SAME day's date only (confirmed: pages 1-4 were
entirely 03.09.2026, page 5 empty) — `konzum_discover()` just pages
forward until an empty page, a handful of requests total, not the
"probe for an hour" mistake `adapters/stokomak.py`'s first cut already
documents making. 188 real stores. 15/188 (8%) hit transient 404s on the
first live run — the listed download link briefly went stale between
page-listing and download time; acceptable loss rate for now, worth
retrying on a later run if it recurs at a higher rate. UTF-8 CSV, real
period-decimal prices.

**Lidl HR** — `https://tvrtka.lidl.hr/cijene` (linked from the main
`lidl.hr` footer as "Pogledaj cijene po trgovinama" — not discoverable from
`tvrtka.lidl.hr`'s own homepage nav, has to come in via `lidl.hr`). ALL
~30 days of history sit on ONE page, no pagination at all — one ZIP per
day, filename settled to `Popis_cijena_po_trgovinama_na_dan_DD_MM_YYYY.zip`
for recent dates (older entries used inconsistent names, e.g.
"cijene za 16.07.zip" — not relied on for daily automation, only the
current stable pattern is matched). **The zip's own internal shape isn't
stable day to day** — confirmed live two different real structures: an
older sample (15.07.2026) was double-nested (an outer zip containing one
inner `Cjenik za DD.MM.YYYY.zip`, which then held the per-store CSVs), but
today's real file (03.09.2026) has the 116 per-store CSVs directly at the
top level, no inner zip — `parse_lidl_zip()` checks for CSVs first and
only falls back to looking for a nested zip, rather than assuming either
shape. **CSV encoding is Windows-1250 (cp1250), not UTF-8** — confirmed
via `chardet` + manual round-trip (ŠIFRA/KOLIČINA render correctly under
cp1250, garble under UTF-8/ISO-8859-2/windows-1252). **Real per-column
decimal-convention mismatch within one row**: most price columns are
period-decimal ("0.45"), but the file's own "Sidrena_cijena" (anchor
price) column is comma-decimal ("0,45", quoted specifically because the
comma would otherwise break the CSV) — `_num()` reuses the exact same
comma-vs-period heuristic `parse_rs.py` already had to build for this
class of problem (single comma + exactly 2 trailing digits = decimal,
else thousands separator).

**Real identity-key bug found live on the first full parse — sku alone,
even sku+barcode, isn't always a unique per-row identity for Lidl HR.**
"Sort." (assortment) SKUs list several real flavor sub-variants under one
sku+barcode — confirmed live: "Nescafé Cappuccino sort.", same €4.19
price, 4 rows differing only in `unit_price` (each variant's real per-100g
weight differs, "112g,148g" etc. — also why `JEDINICA_MJERE` sometimes
holds a comma-joined multi-value string like "100g,120g,140g,130g" rather
than one clean unit token; `size_unit`/other varchar fields are now
defensively length-clamped in `_clean()` after this crashed a batch with
`StringDataRightTruncation`). `hr_price_observations_identity_idx` was
extended to include `barcode` (migration `0020_last_mother_askani.sql`,
COALESCE-wrapped same as `store_label`/`sku` — same NULL-safety lesson
`rs_price_observations_identity_idx` already documents), which resolves
all but the assortment case; `parse_hr.py`'s `_dedupe()` additionally
collapses to last-occurrence-wins on the same key before the `COPY`
batch — same "multi-row-per-identity source" pattern `parse_rs.py`
already needed for IDEA's weekly time series, just a different real
cause. ~2% of the full corpus was affected, not systemic.

**dm.hr** — a single NATIONAL price list (dm's own prices are uniform
across every store, confirmed on their own promo page), one XLSX (not
CSV/XML — dm isn't actually in the law's mandated categories —
supermarket/hipermarket/discount/Cash&Carry — it publishes voluntarily).
22,891 real products, 100% brand+barcode. **Real Excel text-prefix
apostrophes on every text/code cell** (openpyxl reads `'z bregov
mlijeko...` and `'3120672` literally, not as invisible formatting —
stripped in `_clean()`) and the literal string `'--` is dm's own
"no value" sentinel for a missing 30-day-low price. **Header row is
unreliable** — `naziv + šifra` spans what are genuinely two separate
columns of real data (name, then sku — the second column's own header
cell is blank in the source file), so `parse_dm_file()` reads by fixed
column position for this chain specifically, not by header-name lookup
like Konzum/Lidl.

**Known gap, not solved: dm.hr's daily download URL can't be
auto-discovered.** Its price-list article page
(`dm.hr/novo/promocije/nove-oznake-cijena-i-vazeci-cjenik-u-dm-u-2906632`)
is a pure client-side SPA — confirmed live the raw HTTP response has zero
price-list content, and a captured network trace during page load showed
no XHR/API call carrying the link either (only static asset requests).
Unlike Konzum/Lidl, `hr_fetch.py` can't find this with plain
httpx+BeautifulSoup — it takes `--dm-url` as a manual override (found by
opening the article in a real browser and reading the "Preuzimanje:
Važeći cjenik..." link's href) rather than pretending to automate
something that isn't actually automated. Fixing this for real daily
automation needs either a headless browser (a new class of dependency
this codebase has avoided everywhere else) or reverse-engineering dm's
actual CMS API — deferred, not attempted.

**First real run, 2026-09-03: 3,213,258 rows** — Konzum 1,598,018 (173
stores, 15 failed downloads), Lidl HR 1,592,352 (116 stores), dm HR
22,888. Not yet wired into `run_daily.py`/a scheduled job (RS's own
`run_rs_daily.py` is the precedent to follow once this is ready for
that) — this was a one-off manual verification run, same as RS's first
pull was before scheduling was added. `--dm-url` needing a manual value
each time is the main blocker to full automation; Konzum/Lidl HR are
already fully automatable as-is.

## llm_match.py (LLM-based MK product matching) — in progress, real bugs found and fixed live

Block-based LLM clustering (see the file's own module docstring for why
this replaced `match.py`'s fuzzy-score approach). As of 2026-08-30:
**26,233 aliases written, 22,314 products created, 85,738 of the original
103,433 unaliased strings still remaining.** Gated on Gemini free-tier
daily quota (`gemini-3.5-flash-lite`) — observed live to be an irregular/
soft-throttled limit, not a clean once-a-day reset: after fully exhausting
it, a retry an hour later got 10 more requests through before hitting 429s
again, and a retry 10 minutes after *that* got zero. Budget for this by
retrying periodically rather than assuming a fixed reset time.

**Third provider added 2026-08-31: OpenRouter** (`--provider openrouter`,
`call_openrouter()`), a unified OpenAI-compatible gateway in front of many
providers' models. Added specifically for better free-tier throughput than
Gemini: `":free"`-suffixed models get 20 requests/minute regardless of
account credit, and 1,000/day once $10+ in credits has ever been
purchased (50/day below that) — see openrouter.ai/docs/api-reference/limits.
Needs `OPENROUTER_API_KEY` in `.env` (create at openrouter.ai/keys — ask
before adding, same as the other two keys).

**The documented 1,000/day figure does NOT match observed real-world
enforcement — confirmed live 2026-09-02, via both this repo's own request
logs and the user's own OpenRouter account dashboard.** Real usage across
several concurrent `sync`/`cross-chain-merge`/`backfill-*` runs on
2026-09-01 totaled **3,000+ requests to `minimax/minimax-m3:free` within
roughly 24 hours** (3,406 counted from just 3 of that day's several log
files) — more than 3x the documented cap — with no hard account-level
daily cutoff ever hit. The only failures seen were the already-documented
transient upstream noise (embedded 429/401/402/502 from GMICloud
specifically, resolved by retry/restart), never a clean "daily limit
exceeded" response. The account's own `/api/v1/key` endpoint can't explain
this either — its `usage`/`usage_daily` fields are dollar-denominated and
stay `$0.00` for free-model calls regardless of request count, so it gives
no visibility into free-tier request counting at all. **Don't plan around
1,000/day as a real ceiling for this model/account** — whatever the true
enforcement mechanism is (per-provider rather than per-account, a soft
target rather than hard-enforced, or something else), it clearly allows
substantially more in practice. The per-minute limit (20/min,
`OPENROUTER_MIN_INTERVAL_SEC` below) and the transient-error retry logic
remain the real, observed constraints.

**That platform-level cap is necessary but not sufficient** — verified live
2026-08-31 the same "check before trusting" way `GEMINI_MODEL` was: the
first two free models tried (`google/gemma-4-31b-it:free`,
`z-ai/glm-5.2:free`) both 429'd immediately, and the error body's
`limit_source: "upstream_provider_shared_pool"` / `provider_name` fields
revealed why — OpenRouter routes a free model to whichever upstream
actually hosts it for free (Google AI Studio, for the Gemma one), and
*that* upstream's own shared free-tier pool is what throttled, the exact
same class of contention as calling Gemini directly. Picking a Google-
routed free model doesn't route around the Gemini problem at all. Third
try, `minimax/minimax-m3:free` (hosted by GMICloud — not Google, not the
same shared pool), responded immediately and produced genuinely good
output on a real 11-string "НЕСКАФЕ" slice: clean 0.9-confidence clusters
(real LLM decisions, not straggler-fallback), and it correctly separated
actual Nescafé coffee products from unrelated accessories that just
mention "Nescafé" in the name (a whisk, mixers, glass cups) — real
semantic understanding, not keyword matching. Now `OPENROUTER_MODEL`'s
default. The other ~16 free models remain unverified — when trying one,
check its `limit_source`/`provider_name` on any 429 before assuming it's
just "busy," and verify actual clustering quality on a small `--like`
slice before trusting it for a real run, the same discipline applied here.

**Real bug found live 2026-08-31, at the scale of the full ~101k-string
corpus run (not visible on small `--like` slices)**: `minimax/minimax-m3:free`
started returning `'choices'` `KeyError`s on roughly half of requests once
sustained load hit its upstream (GMICloud) — but `_post_with_retry`'s
existing 429-retry logic never saw it, because **OpenRouter sometimes wraps
an upstream 429 as an HTTP 200 with an embedded `{"error": {"code": 429}}`
body** instead of a real 429 status (confirmed by adding a diagnostic print
of the raw body on any missing `'choices'` key —
`[diagnostic] no 'choices' in response body: {"error": {"message": "Provider
returned error", "code": 429}}`). `_post_with_retry` only ever checked
`resp.status_code`, so this class of failure skipped retry/backoff entirely
and just failed the request outright — at full-corpus scale (thousands of
requests over hours) this was dropping roughly half of all requests, not a
rare edge case. Fixed by `_embedded_error_code()`, a helper that peeks at a
200 response's JSON body for this exact wrapped-error shape;
`_post_with_retry` now treats a `_embedded_error_code(resp) == 429` the same
as a literal 429 status. Verified live: the next full run had zero request
failures in its first several requests, versus roughly 50% before the fix.
**Lesson**: a `--like`-scoped small verification run won't surface a
failure mode that only appears under the sustained request volume a full
corpus run generates — don't treat "worked on a small slice" as proof a
new free model/provider is stable at full scale.

**More transient HTTP status codes confirmed live across later runs
(2026-09-01): 402 Payment Required and 401 Unauthorized, both on
`minimax/minimax-m3:free`'s GMICloud routing, both resolving on a plain
restart with zero code change needed.** Neither indicates a real account
problem — confirmed each time by hitting `openrouter.ai/api/v1/key`
directly (`usage_daily: 0`, key valid) and a fresh raw `chat/completions`
call (200, real response) immediately after the failing run, before
restarting. This is the same class of upstream-provider noise the
embedded-429 case above already documents, just surfacing under different
status codes — **the actual lesson generalizes past 429 specifically**:
any sustained run-ending error from this model should be independently
verified against the account/key directly before assuming something is
actually broken, since this specific free-tier routing has now shown 401,
402, 429 (both literal and embedded-in-200), and 502, all transient, all
resolved by a plain restart with the run's own idempotent resume picking
up exactly where it left off.

**A second, distinct JSON-parse failure class found the same way (watching
the full-corpus run's real failure rate, not by inspection) — recoverable,
unlike the embedded-429 one above.** ~7% of requests (5/75 in one sample)
failed with `json.JSONDecodeError`, but the messages split into two
genuinely different causes needing different handling: `"Unterminated
string"`/`"Expecting ',' delimiter"` mean the response was truncated
mid-object — nothing valid to recover, `parse_response()` still raises
those (the existing `resolve_stragglers()` focused-retry/fuzzy-match/
blind-create fallback chain already covers the loss, same as any other
dropped item). But `"Extra data"` is different: `json.loads()` already
parsed a COMPLETE, valid `{"clusters": [...]}` object up to `e.pos` and
only then hit trailing junk — a stray closing ` ``` ` with no matching
opening fence (so the existing leading-fence strip never catches it), or
stray prose after the JSON. That leading object *is* the real, usable
response — discarding the whole request over trailing noise throws away
data that was already correctly generated. Fixed in `parse_response()`:
on an `"Extra data"` `JSONDecodeError`, truncate `text` to `e.pos` and
re-parse once before falling through to the raise; verified live against
the real failing example (`"...СОЛ КРУПНА СО МЕЛНИЦА 90ГР\"]}\n]}\n\`\`\`"`
— recovers the cluster cleanly instead of losing the request. Split
`parse_response()`'s cluster-building loop into `_clusters_from_payload()`
so both the normal path and this recovery path share it rather than
duplicating.

**Real bug found via a cross-chain price-comparison audit, not by
inspection**: building a "same product, price at every chain" report
surfaced a MKD ~90-239 makeup-brush-set merged with a ~1500 MKD Pierre
Cardin body-care gift set — completely different products, **both at
confidence 0.95**, the highest tier this pipeline produces. The existing
low-confidence safety net (`reresolve`, default threshold 0.9) never looks
at 0.95 aliases, so a confident-but-wrong merge like this silently bypassed
it entirely — worse than the already-known "uncertain straggler" problem.

Root cause, found by widening the same price-comparison query into
`audit_price_outliers.py`: **`package_count` (multipacks — "6X330ML",
"4X250ML") was extracted correctly by `normalize.py` but never used as a
blocking/filtering dimension anywhere**:
- `build_blocks()` grouped items into SECTIONs by per-unit size only, so a
  6-pack and a single can (same per-unit size_value) landed in the *same*
  SECTION, relying entirely on the system prompt's "different pack count =
  different cluster" text rule — which the model didn't always follow.
- `match.py`'s `Catalog.candidates()` had the identical gap on the "reuse
  an existing product" path — offered single-unit products as merge
  candidates to multipack items regardless of pack count.

Real confirmed examples: a Coca-Cola 6-pack merged with a single can at
~5.2x the price, Heineken 6-pack at ~5.5x, Red Bull 4-pack at ~3.7x — all
consistent with an uncorrected pack multiplier, not a real chain price
difference. Fixed by adding `package_count` to `Product` (match.py) and to
`build_blocks()`'s grouping key (`(unit_type, package_count or 1)`) —
verified live against the real failing examples that they now block
separately. **241 already-bad aliases found and flagged** (confidence
downgraded to 0.6, via `audit_price_outliers.py --apply`) for the next
`reresolve` pass to re-examine; a live re-run already confirmed the fix
works (the Pierre Cardin case correctly split into its own product on
reresolve, post-fix).

`audit_price_outliers.py` is a standalone, reusable check — not a one-time
script. Compares each multi-chain product's per-chain average price
against the group (pair ratio for 2-chain products, median ratio for 3+),
flags anything implausibly divergent by downgrading confidence below
`reresolve`'s threshold rather than guessing which side of a mismatch is
"right" — that judgment stays with the LLM re-clustering pass. Worth
re-running periodically as the corpus grows, not just after this one
incident.

**Two real `DivisionByZero` crashes found live 2026-08-31**, running this
for the first time against real post-2026-08-30 data: a genuine `$0.00`
price observation exists in the real data (`find_outliers()`'s pair-case
branch divided by the low price unguarded — the 3+-chain branch already
had a zero-guard, the 2-chain branch didn't) and the same unguarded
division recurred in `run()`'s sort/print step. A `$0.00` price is a data
artifact either way (a free promo item, or a parse gap) — not a ratio to
compute, so it's now flagged unconditionally (`_ratio()` returns a
sentinel 999 instead of dividing) rather than crashing.

**Straggler-fallback fragmentation — confirmed live 2026-08-31, two-part
fix.** Under real rate-limit pressure (Gemini's free tier — see above),
most of a run's items end up going through `resolve_stragglers()`'s
last-resort path (the model dropped them, and the focused retry also
failed). The old fallback there created a brand-new product per item with
*no candidate check at all* — so near-identical raw strings that only
differ in word order/spacing/capitalization (e.g. "ПИВО СКОПСКО СМУТ
330МЛ ЛИМЕНКА" vs "СКОПСКО ПИВО СМУТ 330 МЛ ЛИМЕНКА", both real Skopsko
beer strings from different chains) were *guaranteed* to fragment into
separate single-chain products, independent of quota — this isn't a quota
problem, it's a "the fallback path never compares against anything"
problem. Fixed two ways:
- `find_fuzzy_candidate()` — a cheap, deliberately conservative safety net
  now called before `resolve_stragglers()`'s blind-create: a size-blocked
  `catalog.candidates()` lookup, then `rapidfuzz.fuzz.token_sort_ratio`
  (not `token_set_ratio` — see this file's own top-of-section warning about
  that scorer over-merging different flavors; `token_sort` still penalizes
  an extra/different token, it just ignores order) at a high threshold
  (92). A hit reuses the existing product at confidence 0.5 (still well
  under `reresolve`'s 0.9, so it's flagged for a real LLM look later); a
  miss still falls through to blind-create at 0.4, unchanged.
- `llm_match.py consolidate` (new subcommand) — retroactive cleanup for
  aliases *already* fragmented this way (from before the fix, or from a
  prior environment's history that never made it into this one — see root
  `CLAUDE.md`'s "Database snapshots" section). Re-checks every 0.4-confidence
  alias against `find_fuzzy_candidate()`, reassigns hits, deletes
  now-empty products. No LLM calls, free, safe to re-run — confirmed live:
  first pass on this environment's real data merged 20 aliases and deleted
  18 now-empty products (cross-chain-matched products went from 43 to 58
  without spending a single API request), a second pass caught 4 more, a
  third pass found nothing left to merge (converged).
- **A real crash surfaced while building `consolidate`**: it originally
  committed once at the end of the whole run (the exact same mistake
  already fixed in `parse.py` — see the note there — made fresh in new
  code before this file's own policy had sunk in). Since the loop can
  itself delete a product partway through, and the in-memory `catalog` is
  a single snapshot from the start, a later item's stale match sometimes
  pointed at a product an earlier item in the *same* run had just
  deleted — `ForeignKeyViolation`, uncommitted, so nothing was actually
  lost, but it did crash mid-run. Fixed by committing per merge and
  re-checking the target still exists in `products` right before
  reassigning into it (skip and leave for the next idempotent run if not,
  rather than crash).

## categorize.py (canonical category taxonomy) — schema built 2026-08-31, classification pass not yet run

Same block-based LLM clustering idea as `llm_match.py`'s product matching,
applied to raw per-chain *category* strings instead of product names —
`categories`/`category_aliases` tables mirror `products`/`product_aliases`
exactly (see `services/api/src/modules/database/schema.ts`), and the script
reuses `llm_match.py`'s provider plumbing (`_PROVIDERS`,
`_post_with_retry`, `call_gemini`/`call_openrouter`/`call_llm`) and
response parsing (`Cluster`, `parse_response`) rather than duplicating
them — don't let the two prompts' JSON response shapes drift apart without
updating both call sites of `parse_response()`.

**Real, much smaller scale than product matching**: 4,140 (chain,
raw-category-string) pairs, 4,044 distinct strings, 27 requests total for
the whole corpus (confirmed via `--dry-run` 2026-08-31) — vs. product
matching's ~2,700+ requests. No size-based blocking needed or possible (a
category string has no physical size), so `categorize.py` just chunks
flatly at `MAX_STRINGS_PER_REQUEST` (150).

**Scope: only `ramstore`, `kipper`, `stokomak`, `vero`, `zito` ever
originate a classification** — confirmed live 2026-08-31 by sampling real
data, not assumed:
- **KAM's own "description" field is a reformatted product name, not a
  category.** Real samples: `"SPRITE ПИЈАЛАК ГАЗИРАН"`, `"KINDER ЧОКОЛАДО
  МЛЕЧНО"`, `"GARNIER БОЈА ЗА КОСА НАТУРАЛ БР. 7"` — every one of these is
  a specific branded product, not a shelf category (explains why KAM alone
  has 3,385 distinct "category" strings — an order of magnitude more than
  any other chain, because it's actually near-per-product granularity).
  Classifying it as categories would be meaningless.
- **Dim and Zurmarket have zero category data extracted at all** — 0 of
  ~145,000 combined rows have a non-null `description`. A real gap in the
  `ceni_zur.py` platform's parser (see that adapter's own CLAUDE.md
  section), not something `categorize.py` can work around.
- Ramstore's raw strings looked suspiciously numerous too (2,604 distinct)
  but sampling confirmed they're genuinely category-level (hair dye,
  universal cream, cleaning product, chips, lip balm, cosmetic set) — just
  more granular subcategories than the other four chains, not product
  names like KAM's.

**A KAM/dim/zurmarket-only alias still gets a real category for free, no
special-casing needed** — this was the user's own idea, and the schema is
built specifically to make it fall out for free: `products.categoryId` is
a column on the shared *product* row, not per-alias. `apply_known_
categories()` joins `product_aliases` → `price_observations.description` →
`category_aliases` to find *any* sibling alias (any chain, including ones
this script never classifies directly) whose raw description is already
classified, and sets it on the product. The moment cross-chain product
matching (`llm_match.py`) links a KAM alias to a product that e.g. a
`zito` alias already contributed a classified description for, every
alias of that product — KAM's included — inherits the category through
`product_id`, automatically. Wired into `run_daily.py` (unconditional,
cheap — one indexed `UPDATE ... FROM` join, same pattern as `match.py`'s
`apply_known_aliases()`, same reasoning for why it has to run daily rather
than once).

**Fuzzy fallback mirrors llm_match.py's straggler safety net**
(`find_fuzzy_category`) but is deliberately *not* size-scoped the way
`find_fuzzy_candidate` is (categories have no size to block on) — it
checks a dropped string against *every* existing category, so it's a
wider net and stays at a conservative threshold (90) for that reason.

**Not yet run for real** — schema migrated (`0007_curvy_leader.sql`),
script built and dry-run-verified (27 real requests previewed, output
looked correct), but the actual `sync` classification pass was
deliberately held until the concurrent `llm_match.py` product-matching run
against the same OpenRouter account/quota finishes — see root `CLAUDE.md`'s
Build order note. Run `uv run categorize.py sync --provider openrouter`
once that's clear, `--dry-run` first if it's been a while and the corpus
may have shifted.

## audit_brand_consistency.py — verifies EXISTING merges, complements audit_price_outliers.py

A different failure mode than `audit_price_outliers.py` catches, found
live 2026-08-31 by inspecting real cross-chain matches: "ПАРМЕЗАН МЕГЛЕ
40гр" (Megle-brand Parmesan) and "ПАРМЕЗАН ФОРГРАНА 40гр" (Forgrana-brand
Parmesan) merged into one product, prices 41-70 MKD across the group — a
believable ~1.7x cross-chain markup spread, *under*
`audit_price_outliers.py`'s 1.8x `MEDIAN_RATIO_THRESHOLD`, so that script
doesn't flag it. Price-ratio audits are calibrated for drastic wrong
merges (order-of-magnitude price gaps), not a same-category-different-
brand merge where a real cross-chain markup difference is genuinely
plausible even for a *correct* match.

**A cheap text-similarity check doesn't reliably catch this either** —
"ПАРМЕЗАН МЕГЛЕ 40гр" and "ПАРМЕЗАН ФОРГРАНА 40гр" share most tokens
(ПАРМЕЗАН, 40, ГР) and differ only in the brand word, the exact same
token-overlap failure `llm_match.py`'s own module docstring documents
`rapidfuzz` having on products generally (over-merging different variants
that share most tokens). This needs the same real semantic judgment an
LLM call gives the original matching — a heuristic won't do it reliably.

`audit_brand_consistency.py` sends every product with 2+ distinct raw
strings (batched, `PRODUCTS_PER_REQUEST=20` per request) to an LLM and
asks whether every string in the group really is the same brand/variant,
not just similar wording — flags (downgrades confidence, same
`reresolve`-feeds-on-it mechanism as `audit_price_outliers.py`, never
auto-splits) whichever raw strings the model calls out as not belonging.
Reuses `llm_match.py`'s provider plumbing (`_PROVIDERS`,
`_post_with_retry`, `call_gemini`/`call_openrouter`/`call_llm`) rather
than duplicating it. **Complements, doesn't replace,
`audit_price_outliers.py`** — that one is free/instant and catches
drastic price-implausible merges; this one costs real LLM calls (but
cheap: 402 products / 21 requests total, confirmed via `--dry-run`
2026-08-31) and catches subtler brand/variant merges price alone won't
surface.

Built and dry-run-verified 2026-08-31 (confirmed it correctly surfaces
all 6 real Parmesan raw strings for the LLM to judge), but — same as
`categorize.py` — the actual run was held until the concurrent
`llm_match.py` product-matching run finished, same shared-quota reasoning.

**Real bug found on the first live run (not caught by `--dry-run`,
since dry-run never calls a provider): `call_gemini()`/`call_openrouter()`/
`call_llm()` hardcoded `llm_match.py`'s own module-level `_SYSTEM_PROMPT`
— they didn't take it as a parameter at all.** `categorize.py` and
`audit_brand_consistency.py` both reuse those functions (rather than
duplicating provider plumbing, see above), each with their own, different
`_SYSTEM_PROMPT` — but every call silently sent `llm_match.py`'s
*product-matching* prompt regardless of which script called it. Confirmed
live: `audit_brand_consistency.py`'s first real run got back
`{"clusters": [...]}` (the product-matching response shape) instead of
its own requested `{"results": [...]}` on every request, so
`parse_audit_response()` KeyError'd 5 times in a row and the run's
circuit breaker aborted it — the model was correctly following the
prompt it actually received, just not the one the script intended to
send. `categorize.py` has the identical bug and would have failed the
same way the first time it actually ran (never caught before this,
since it was only ever dry-run). Fixed by adding `system_prompt: str =
_SYSTEM_PROMPT` as a real parameter to all three `call_*` functions (and
threading it through `_message_params()`) — existing `llm_match.py` call
sites are unaffected (the default preserves old behavior), but
`categorize.py`/`audit_brand_consistency.py` now explicitly pass their
own `_SYSTEM_PROMPT` (`caller(prompt, _SYSTEM_PROMPT)`) instead of relying
on a module-level global that was never theirs. **Lesson for the next
script that reuses this provider plumbing**: `--dry-run` alone doesn't
prove a new prompt actually reaches the model — it never calls a
provider. Verify with one real call (or a small `--like`-scoped real run)
before trusting a `--dry-run`-only script's first full run.

## Category hierarchy — two levels, main categories are a curated fixed list

`categories.parentId` (nullable self-FK) makes a two-level tree: `null` =
main category, set = subcategory under that main one. Free-form LLM
clustering of main categories (`consolidate_main_categories`) converged to
104 main categories — real, but too granular for actual browsing (the
whole point categories exist for — see root `CLAUDE.md`'s Products nav
section). **`SEED_MAIN_CATEGORIES` is a curated, bounded list (25, in
code) based on what this session actually observed in the real data**, not
guessed in advance — `force_consolidate_to_seed()` (`categorize.py
force-seed`) maps every existing main category onto the closest seed
category (never creates a new one) and deletes the now-empty original.
Confirmed live 2026-08-31: 97 organically-grown main categories → exactly
25, matching the seed list precisely. If a genuinely new top-level
department turns up later (not covered by any of the 25), extend
`SEED_MAIN_CATEGORIES` in code — don't let a future `force-seed` run (or
`sync`'s own free-form main-category creation) invent one on its own;
`sync`/`assign-parents` will keep preferring the seed set naturally once
it's the only thing with children (their own "EXISTING MAIN CATEGORIES"
prompt section is sourced from `load_main_categories()`, which only
returns main categories that actually have subcategories linked).

**Real bug found live 2026-08-31, twice, same root cause**: `psycopg`
returns `uuid` columns as real `uuid.UUID` objects, not strings — but an
LLM's JSON response always gives ids as strings. A plain Python `in`/dict
lookup comparing the two (`if m in valid_ids`, `if product_id not in
by_id`) silently matches nothing, every time, rather than raising —
`UUID(...) == "same string"` is just `False`. First hit in
`consolidate_main_categories()` (reported "0 duplicate main category link
merged" twice in a row despite the model's response independently
confirmed correct via a raw debug call); the exact same pattern in
`audit_brand_consistency.py`'s `by_id` lookup almost certainly explains
*that* file's earlier "0 product(s) found inconsistent" full-run result
too — not genuine model agreement, as first concluded, but this same
silent type mismatch dropping every result. Fixed by `str()`-coercing the
DB-sourced id before building the Python-side set/dict in both files. SQL
parameter binding elsewhere in this codebase (e.g. `get_or_create_main_
category`'s existence checks, `reresolve_alias`'s `UPDATE ... WHERE id =
%s`) doesn't have this problem — psycopg coerces a `str` parameter for a
`uuid` column correctly there; it's specifically pure-Python membership
checks that silently break. **Audit any future script doing an in-Python
id lookup against LLM output for the same pattern** before trusting a
"nothing matched" result at face value.

**Also hardened same day**: `get_or_create_main_category()`/`_resolve_
category_id()` no longer trust an LLM-provided `existing_category_id`/
`main_category_id` blindly — a real `ForeignKeyViolation` crash confirmed
the model can hallucinate a plausible-looking UUID that was never actually
shown to it, instead of correctly returning `null` + a name for a new
category. Both now verify the id actually exists first, falling back to
name-based lookup-or-create (or raising a catchable `ValueError`, not a
raw DB exception, if even the name is missing) — and every per-item call
site is wrapped so one bad LLM response can't lose an entire batch's
otherwise-good progress.

**That last claim ("every per-item call site is wrapped") turned out to be
incomplete — real crash found live 2026-09-01, `categorize.py sync`'s
first run against that day's fresh 8-chain ingest.** A cluster came back
from the model with a null/empty `name` (the subcategory name field) in
an otherwise-normal response. `_resolve_category_id()` handed it straight
to `create_subcategory()`'s raw `INSERT` with no check — `categories.name`
is `NOT NULL`, so Postgres correctly rejected it, but as a
`psycopg.errors.NotNullViolation`, not the `ValueError` that `run()`'s
per-cluster `except ValueError` was actually watching for. The mismatch
meant the "one bad cluster can't lose the batch" design documented right
above didn't actually hold for this specific field — the raw DB exception
propagated past the try/except entirely and killed the whole process.
Fixed the same way `get_or_create_main_category()` already guards its own
`name` parameter: validate `cluster.name` is non-empty before calling
`create_subcategory()`, raise `ValueError` (the type the caller already
expects) if not. Verified live: re-running after the fix completed
cleanly, and confirmed the crashed run's earlier progress (2 of 3
requests) had already been safely committed per-request, so the resume
only needed to redo the one failed request's worth of work. **Lesson**:
"every call site is wrapped" needs to mean wrapped against the actual
exception type a raw DB constraint raises, not just the deliberately-
raised `ValueError`s already anticipated — the two are easy to conflate
until a real null/missing field proves the gap.

## products.brand was silently never written — real bug, fixed 2026-09-01

Found while investigating whether RS's (Serbia) barcode-rich data overlaps
with MK products by brand — that check needed `products.brand` populated,
and it wasn't: **0 of 86,938 existing products had a brand set**, despite
`llm_match.py`'s `_SYSTEM_PROMPT` explicitly asking for one and every LLM
response actually returning one (`Cluster.brand`, parsed at line ~687).
Root cause: `match.py`'s `create_product()` never accepted a `brand`
parameter at all, and its `INSERT` never included the `brand` column — so
the value was extracted from every single LLM response, at real API cost,
then simply discarded before ever reaching the database. Not a `--dry-run`
catchable bug (the field genuinely flows correctly all the way through
`Cluster`, it's the DB-write step specifically that drops it), and not
something any of this session's own audits would have caught either (they
check merge correctness, not column completeness).

Fixed: `create_product()` now takes `brand: str | None = None` and writes
it; `apply_block()`'s real LLM-cluster call site (the only one with actual
brand data available) now passes `cluster.brand` through. The two fallback
call sites (`resolve_stragglers()`'s blind-create in both `match.py` and
`llm_match.py`) correctly stay unchanged — those paths never had brand
data to begin with (no LLM cluster involved), so `None` there is accurate,
not a gap.

**Not retroactively backfilled** — the ~87k products created before this
fix still have `brand = NULL`. A real backfill would need either a new LLM
pass specifically extracting brand from each product's existing
`canonical_name` (cheap — no need to re-cluster, just ask "what's the
brand"), or accepting the gap and letting it self-heal slowly as
`cross-chain-merge`/future `sync` passes touch each product again. Neither
attempted yet — flagged here as a known, real, unresolved gap rather than
silently left implicit.

## llm_match.py cross-chain-merge — retroactive fix for a real cross-run matching gap

Added 2026-09-01, found live while inspecting fresh-produce matching:
every apple/potato/onion product then in the database was single-chain
only, despite those being near-certainly carried at every chain. Root
cause isn't a matching-quality bug — it's structural. `sync()`'s
`build_blocks()` only ever clusters raw strings that are unaliased AT THE
SAME MOMENT a given run starts; if chain A's version of a product got
matched in an earlier run and chain B's identical item only entered the
unaliased queue later (a later day's fresh ingest, or a later slice of
the same backlog), the two are never in the same LLM call together and
permanently end up as two separate single-chain products describing the
same real thing — no future `sync()` run retroactively looks back at
already-matched products to check for this.

`cross_chain_merge()` (CLI: `cross-chain-merge`) is the fix: groups
EXISTING single-chain products by `(categoryId, unitType, sizeValue,
packageCount)` and asks the LLM which ones are actually the same product
across chains. **Category is required as part of the blocking key, not
just size** — `single_chain_products()`'s own docstring explains why:
blocking by size alone across the *full* single-chain catalog (every
category at once, unlike a normal `sync()` run's much narrower pool)
would group wildly unrelated products sharing a common size, e.g. 500g
flour with 500g cheese — the same size-only-blocking trap
`trim_existing()` already warns about elsewhere in this file, just worse
at this pass's scale. A product with no `categoryId` yet is skipped, not
a bug — it'll be covered once `categorize.py`'s `apply_known_categories()`
reaches it.

Verified live on a real `--like "јаболк"` slice before trusting a full
run (same discipline as everywhere else in this pipeline): 35 single-chain
apple-related products, grouped into 7 same-category/size groups, 2 real
merges found (a Frank apple-cinnamon tea trio, a Podravka apple-cinnamon
tea pair) — confirmed directly in the DB afterward (3 aliases/3 chains and
2 aliases/2 chains respectively, exactly as expected) — and correctly did
NOT merge groups of genuinely different baby-food flavors that shared a
category/size/pack-count but were different real products, proving the
"different variety ≠ match" instruction in `_MERGE_SYSTEM_PROMPT` actually
holds under real model output, not just in the prompt text.

**Meant to be re-run periodically, like `consolidate()` — never a
one-time fix.** `sync()` keeps creating new single-chain products as it
works through the backlog, so any single `cross-chain-merge` run only
ever catches merges among whatever single-chain products exist at that
moment; new single-chain products created afterward need a later run to
catch. Safe to run concurrently alongside an in-progress `sync()` — they
share the same OpenRouter rate limit (mild throughput sharing, same as
any other concurrent pair of jobs this session already relied on) but
don't step on each other's data: `sync()` only ever touches unaliased
strings, this only ever touches already-aliased single-chain products.

`apply_cross_chain_merge()` reuses the exact `still_exists`-before-
reassigning pattern `consolidate()` already established (commit per
merge, re-check the target product wasn't already consumed by an earlier
merge in the same run, skip rather than crash) — see that function's own
CLAUDE.md entry above for the original incident that pattern comes from.

**Real crash found live 2026-09-01, on the first full (non-`--like`)
run — the `still_exists` pattern above was applied incompletely.** The
first version only checked that each `merge_id` still existed before
reassigning onto `keep_id` — it never checked that `keep_id` ITSELF still
existed. A single LLM response can return internally overlapping merge
instructions (e.g. `{"keep_id": "A", "merge_ids": ["B"]}` followed by
`{"keep_id": "B", "merge_ids": ["C"]}` in the SAME response) — by the time
the second entry runs, B (that entry's own `keep_id`) was already deleted
as the first entry's merge target, so reassigning C onto it raised an
uncaught `ForeignKeyViolation` that killed the whole process (41 merges
already committed by that point were safe — each request commits
independently — only the in-flight request's work rolled back, psycopg's
connection context manager rolls back automatically on an uncaught
exception). Fixed two ways: `apply_cross_chain_merge()` now checks
`keep_id` exists up front, same as `merge_id`; and the caller wraps each
individual merge instruction in its own try/except (rollback + skip on
failure) so any OTHER unexpected error can't take down the rest of a
request's otherwise-good merges either. Restarted clean after the fix —
confirms this file's own recurring lesson (see `consolidate()`'s and
`categorize.py`'s incidents above) that "check the target still exists"
has to mean EVERY id a write touches, not just the ones an author happens
to think of first.

## build_catalog.py — new structured catalog (brands/catalog_products), piloted against Vero + KAM, 2026-09-03

**Dropped 2026-09-15 — do not re-run this script.** `catalog_products` (and
`price_observations.catalogProductId`) were removed from `services/api`'s
schema; this script would now fail immediately (the table it writes to no
longer exists). It was never wired into `run_daily.py`/`run_llm_pipeline.py`
(no scheduler ever called it), so nothing else needs updating to stop
calling it. Superseded by `build_silver_products.py`'s `silver_products`
table — see that section below and root `CLAUDE.md`'s `brands`/
`silverProducts` schema comments for why the two tables coexisted and why
this one lost: scoped to the same Vero+KAM data as `silver_products`, never
grew beyond it, its exact-tuple matching underperformed the LLM-clustering
approach `silver_products`'s pipeline uses (94 vs 231 matches on the same
chain pair), and the two tables sharing one `brands` registry had already
caused real duplicate-brand-entity bugs. The section below is kept as
history of what this script did and found, not as active documentation —
its own real crashes/fixes (the hallucinated-category_id guard, etc.) are
still useful reading for `build_silver_products.py`'s own design.

A deliberate inversion of `llm_match.py`'s own order, built after a long
design discussion converged on a real, diagnosed problem: `products
.canonicalName` is free LLM prose (`apply_block()` inserts `cluster
.canonical_name` straight from a model response), not derived from
anything structured, and `products.brand` is a plain text column with no
entity/alias table behind it (two rows for the same real brand can carry
different spelling/casing/script with nothing tying them together). This
script builds a genuinely separate, additive-only model instead:
`brands`/`brand_aliases` (mirrors `categories`/`categoryAliases`'s
already-proven "LLM-discovered entity, not free text" shape) and
`catalog_products` (`services/api`'s schema.ts has this table's own
detailed column comments) — see `price_observations.catalogProductId`,
added alongside the existing `productId`, not replacing it; nothing
about the old `products`/matching pipeline changes.

**The actual point**: extract brand/packaging/variant per raw string
FIRST (a per-item extraction call — no clustering judgment), THEN let
the structured tuple `(categoryId, brandId, variant, sizeValue,
sizeUnit, packageSize, attributes)` do cross-chain matching mechanically
— `find_or_create_catalog_product()`'s lookup. Verified live on a real
23-item Skopsko beer slice (Vero+KAM): two genuine cases where a Vero
raw string and a KAM raw string for the same real product ("ПИВО СКОПСКО
СМУТ 1.35Л" vs "ПИВО СКОПСКО СМУТ 1,35Л") converged onto ONE
`catalog_products` row automatically, with zero LLM judgment call
involved in that specific match.

Scoped to Vero + KAM only for this first pass (not all eight MK chains,
not HR/RS) — a real, verifiable slice rather than a full-corpus
commitment; ~40,683 distinct `product_aliases` rows across the two
chains (Vero: 37,029, KAM: 3,654).

**Category reuse, not re-derivation**: where a raw string's
`product_aliases.productId` already points at a `products` row with a
`categoryId` set, that's reused directly — no fresh classification call.
Only raw strings with no inherited category go through a
`categorize.py`-style classification pass (its own
`build_classify_prompt`/`parse_classify_response`/`load_subcategories`/
`_CLASSIFY_SYSTEM_PROMPT` are imported and reused, not duplicated).
**Known, pre-existing gap this surfaces but doesn't fix**: a raw string
can inherit a WRONG category from the old pipeline (confirmed live:
"ПИВО СКОПСКО ЛИМЕНКА 500МЛ 6/1" inherited "Чаши за пиво"/Beer-glasses
instead of "Пиво"/Beer, splitting it into its own `catalog_products` row
separate from the other identical-except-category Skopsko can) — this
script faithfully reproduces whatever the old pipeline already decided,
it doesn't re-judge it. Out of scope for this pass per the plan; would
need a real audit of the old `apply_known_categories()`-inherited data
to fix properly.

**Two real bugs found and fixed during live verification, before the
full run started** (same "verify on a small slice first" discipline this
whole file already documents everywhere else):
- **Packaging bled into `variant`** — the first version of
  `_EXTRACT_SYSTEM_PROMPT` listed "packaging" as an example of what
  `variant` should capture, so "ЛИМЕНКА"/can and "ШИШЕ"/glass bottle
  ended up as variant text instead of the separate structured field the
  user actually asked for ("there is also packaging, can or glass").
  Fixed: packaging is now its own extracted field
  (`can`/`glass`/`plastic`/`tetra`/null), stored in `catalog_products
  .attributes` (`{"packaging": "can"}`) — and it's part of the matching
  tuple too, not just decorative: a can and a bottle of the same
  brand+variant+size are genuinely different retail SKUs (confirmed
  live, Skopsko "Лименка 500ml" vs "Шише 500ml"), so `find_or_create_
  catalog_product()` compares `attributes` (`is not distinct from`,
  NULL-safe) alongside brand/category/variant/size/packageSize.
- **Extraction was inconsistent across a batch of near-identical
  items** — sending 23 Skopsko-brand lines in one request, the model
  extracted `brand: "Скопско"` correctly on the first occurrence but
  returned `null` for most of the 22 repeats (apparently treating
  repetition as a reason not to re-state the obvious, despite the prompt
  never asking for that). Fixed by an explicit instruction in
  `_EXTRACT_SYSTEM_PROMPT`: evaluate every line completely
  independently, repetition across lines is NOT a reason to omit a
  field on later ones. Also found the same run: extracted text sometimes
  carried stray wrapping quote characters (`"'СКОПСКО'"` instead of
  `"СКОПСКО"`) despite the prompt never asking for quotes — added
  `_sanitize()` (strip whitespace + leading/trailing quote chars) as a
  defensive cleanup on every extracted brand/variant/canonical-name
  value, same "don't trust raw LLM text verbatim" discipline
  `llm_match.py`'s own `_embedded_error_code`/JSON-recovery fixes
  already established.
- **`psycopg`'s `Json()` wrapper binds as SQL `json`, not `jsonb`** —
  `attributes is not distinct from %s` crashed with `operator does not
  exist: jsonb = json` the first time a real `attributes` value was
  compared. Fixed by using `psycopg.types.json.Jsonb` instead of `Json`
  — worth remembering for any future JSONB column write/compare in this
  codebase, this is the first one.
- **`canonicalName` silently hid `packageSize`** — a single can and a
  4-pack of the exact same can rendered as the IDENTICAL name (both
  correctly landed on separate `catalog_products` rows, since
  `packageSize` is part of the match tuple, but the display name gave no
  way to tell them apart). Fixed: `build_canonical_name()` now prepends
  `"{packageSize}x "` when `packageSize > 1`.

**Third real bug, found live on the actual first full run (not caught by
the small-slice verification above — same "a slice can't prove full-scale
behavior" lesson `llm_match.py`'s own embedded-429 incident already
documents)**: a hallucinated `category_id` from pass 3's classification
call reached `find_or_create_catalog_product()` completely unchecked and
crashed the whole process with a `ForeignKeyViolation` after ~3.5 hours,
partway through pass 4. `categorize.py`'s own `classify_products()`
already guards against exactly this (validates the returned id against
`load_subcategories()`'s real set, treats a hallucinated one as "no fit"
rather than trusting it) — this script called the lower-level
`parse_classify_response()`/`build_classify_prompt()` directly and
skipped that validation. Fixed by adding the identical
`str()`-coerced-set check. Good news from the crash: `find_or_create_
catalog_product()`/`backfill_price_observations()` commit per item, so
the 4,059 `catalog_products` and 147,652 `price_observations` rows
already written before the crash were safe and correct — restarting the
full run just re-matches into them (lookup-first brand resolution,
tuple-matching catalog_products) rather than duplicating, at the cost of
redoing the extraction pass's LLM calls (this script isn't optimized to
skip already-processed aliases on a re-run, an accepted tradeoff for
this first pass per the approved plan).

**Fourth real bug, found immediately after adding the skip-already-done
fix above**: the obvious way to skip already-backfilled aliases on a
re-run — a correlated `NOT EXISTS` subquery against `price_observations`
per alias, directly in `target_aliases()` — turned out to cost ~54ms
PER lookup (confirmed via `EXPLAIN ANALYZE`): `price_observations` has no
plain equality index on `raw_string`, only the ILIKE-oriented trigram
GIN index (`price_observations_raw_string_trgm_idx`, added earlier this
session for catalog-admin's unmatched-string search), and Postgres was
using that via an expensive bitmap scan for exact `=` matching too. At
~40,683 aliases that would have taken upwards of 35 minutes just to
compute the target list on every single re-run — worse than the LLM
calls it was trying to save. Fixed by `already_done_pairs()`: one bulk
query over the small `catalog_product_id IS NOT NULL` slice (already
indexed, `price_observations_catalog_product_id_idx`), building an
in-memory set the caller checks against per alias instead of a per-row
DB round trip. Verified live: 6 seconds instead of 35+ minutes, correctly
found ~4,154 already-done aliases and excluded them (36,529 real targets
remained after the earlier crash's partial progress).

Full run (Vero + KAM, all ~40,683 aliases) launched in the background
2026-09-03, crashed and restarted 2026-09-04 after the fixes above — see
this file's own git history / a later session for final real numbers
once it completes; same long-running-background-job pattern as
`backfill_brand`/`classify_products` earlier the same day.

## brand_logos.py — brands.logoUrl/imageUrl backfill, 2026-09-03 to 2026-09-04

Built and functionally verified (5 real test brands, inserted then
deleted — Dukat/Nescafe/Coca-Cola/Скопско/Домашен производ) independently
of `build_catalog.py`'s main run, since it only needs `brands` rows to
exist, not a full pipeline run.

**Real live finding: Clearbit's public logo API (`logo.clearbit.com`) is
dead** — DNS doesn't resolve at all any more (sunset after the HubSpot
acquisition, evidently). Uses Google's favicon service instead
(`google.com/s2/favicons?domain={domain}&sz=128`) against an LLM-guessed
real domain per brand (e.g. "Dukat" -> "dukat.hr") — string-mangling a
domain from the brand name would be far less reliable than just asking.

**Real live finding: Google's favicon service never errors on a domain
with no real favicon — it silently returns a generic 16x16 globe
placeholder instead.** Confirmed by fetching a deliberately-nonexistent
domain's favicon and comparing byte-for-byte (md5) against a real brand's
wrong-guessed domain — identical bytes. `fetch_placeholder_fingerprint()`
establishes this fingerprint live at the start of each run (not
hardcoded — Google could change the asset) and every result is checked
against it; a match means "no real logo," left `null`, never stored as
if it were real. First real test: 3/5 brands got a genuine logo URL
(Dukat, Nescafe, Coca-Cola); the other 2 (a generic "Домашен производ" —
homemade/no-brand item, and "Скопско" — the model wasn't confident
enough to guess its domain) correctly stayed `null` rather than storing
a wrong guess.

**Two more real bugs found live 2026-09-04, checking why "Tikveš" (a
real, major Macedonian winery, tikves.com.mk) kept coming back with no
logo despite the domain guess being correct in isolation**:
1. No retry on a transient favicon-fetch failure silently became a
   permanent "no logo found," indistinguishable from a genuine miss —
   fixed, `_fetch_with_retry()` retries a couple of times before giving
   up (and is now used for every fetch in this file, not just the
   favicon).
2. A wrong-but-REAL domain is worse than a placeholder, and nothing
   caught it. Confirmed live: guessing "tikves.com" instead of the real
   "tikves.com.mk" returns a genuine, non-placeholder favicon — a
   completely unrelated business's real logo, nothing to do with wine —
   which would have been silently accepted as Tikveš's own. Fixed:
   `verify_domain()` fetches the domain's actual homepage and checks
   whether the brand name (or its Cyrillic->Latin transliteration —
   `cyrillic_to_latin()`, ported from `services/api`'s
   `mk-translit.helpers.ts`, since a Macedonian brand's real site may be
   Cyrillic, Latin, or bilingual with no consistent pattern) actually
   appears on the page before trusting the favicon at all.

**Real, still-open limitation found live the same day, on a genuinely
different brand than Tikveš**: `verify_domain()`'s "does the name appear
on the page" check is a weak signal for a short/generic/common-word
brand name specifically. A real "Gala" (Macedonian salami brand —
"Gala Пилешка посебна", chicken salami) got matched to `connect.gala.com`,
an unrelated blockchain-gaming platform that simply also uses the word
"Gala" throughout its own site. Cleaned up by hand (the one instance
found); not fixed at the mechanism level — a name-substring check can't
distinguish "the same real business" from "a coincidentally-named
different one," and doing that reliably would need something stronger
(e.g. cross-checking the page's own apparent industry/category against
the product category this brand is attached to). Flagged, not silently
trusted: **spot-check short/generic brand names specifically** before
trusting this script's results wholesale, longer/more distinctive names
(Tikveš, Nivea) are much lower risk.

**`--global-only` (added 2026-09-04)**: classifies brands global vs
local first (`classify_global()`, its own cheap LLM pass, no network
fetching) — global ones get the full domain-guess + image-fetch attempt,
local/unclassified ones are left `null` for manual review via
`apps/web`'s `/admin/brands` page (see `services/api/CLAUDE.md`'s
"Brands admin" section) rather than guessed at. Real first run: of 2,561
remaining brands, only 86 classified global, of which ~10 got a real
image beyond just a favicon.

**`logoUrl` and `imageUrl` are two separate columns, not one field doing
double duty** — at the user's own explicit request, 2026-09-04.
`find_brand_assets()` now returns `(logo_url, image_url)` as two
independent results instead of one overriding the other: `logo_url` is
always the small favicon-style brand mark; `image_url` (only attempted
under `--global-only`) is the site's own `og:image` — usually real
marketing photography, a genuinely different kind of asset from a clean
logo mark. `find_og_image()` regex-extracts the `<meta property="og:image">`
tag, resolves a protocol-relative or root-relative URL against the
domain, and HTML-unescapes it (a real bug found immediately: Nivea's
own og:image URL had literal `&amp;` instead of `&` before this fix).

Stores the live external URL directly in both columns, not a
downloaded/re-hosted copy — same "store the URL, not the bytes" pattern
`products.imageUrl` already uses. Real, undisguised caveat: this depends
on an undocumented Google endpoint (for the favicon) staying up, fine
for this pass but worth revisiting (a real logo CDN, or self-hosting)
before relying on it in production. Manually-collected assets (the
admin Brands page's uploads) are a genuinely different, locally-hosted
path — see `services/api/CLAUDE.md`'s "Brands admin" section, including
the `sharp`-based auto-resize those uploads go through that this
automated script's external URLs never need.

## find_exact_duplicates.py / find_fuzzy_duplicates.py — merge-candidate detectors for the admin review queue, 2026-09-02

`cross_chain_merge()` (above) auto-merges with zero human review — a real
risk, already proven live in this same file (a fuzzy-similarity pre-filter
for that function's auto-merge path, built then fully reverted after
finding real false positives). Rather than trying to make the automation
itself safer, `services/api` grew a merge-review admin UI
(`src/modules/merge-review`, see its own `CLAUDE.md`): these two scripts
are DETECTORS ONLY — they queue suspected-duplicate groups as
`merge_candidates`/`merge_candidate_members` rows and never merge anything
themselves; a human approves/rejects in the UI, and only approval runs the
real merge SQL (`services/api`'s `MergeReviewService.approve()`, a
TypeScript port of `apply_cross_chain_merge()` above). Both are idempotent
via the same `already_queued()` helper (in `find_exact_duplicates.py`,
imported by the fuzzy one): skip a group if a pending/rejected candidate
already exists covering that exact member-product-id set.

`find_exact_duplicates.py` — byte-identical `canonical_name` text,
`source='exact_duplicate'`. Zero ambiguity, safest possible signal. 186
real candidates queued on the first live run. **Deliberately does NOT
block by category_id** (unlike `group_merge_candidates()`/
`cross_chain_merge()`) — only (unitType, size, packCount) — since
`single_chain_products(require_category=False)`, added 2026-09-02: a real
case (two identical-text Evian still-water listings split across sibling
categories "Ароматизирана вода"/Flavored Water vs "Other Beverages", same
parent, a categorize.py misclassification) was invisible to every
category-blocked detector until then. Once text is byte-identical,
category adds no distinguishing signal — dropping it can only surface more
true positives, never a false one. Re-running after this fix found 1,708
new candidates (up from 186) — most from the ~31k products with no
category at all (see the "products without categories" investigation
earlier this session), not just sibling-category splits. Still bounded by
the same single-chain-only scope gap as `cross_chain_merge()` — a pair
where one side has already grown to 2+ chains independently (e.g. a
high-traffic brand like Coca-Cola/Pepsi, partially consolidated by
`cross_chain_merge()` already) falls out of `single_chain_products()`'s
pool entirely and needs a different pass, not yet built.

`find_fuzzy_duplicates.py` — near-duplicate (not exact) text within the
same block, `source='fuzzy_suggestion'`, `rapidfuzz.fuzz.token_sort_ratio`
scorer (same one `find_fuzzy_candidate()` above uses), threshold
`FUZZY_SUGGEST_THRESHOLD=95` — deliberately HIGHER than that function's
own `STRAGGLER_FUZZY_MERGE_THRESHOLD=92`, even though it's the same
scorer: 92 is proven safe under a NARROWER block (also blocked by the
chain's own raw description text) — this scan reuses the same BROAD
(category, size)-only blocking `cross_chain_merge()`/
`find_exact_duplicates.py` use, the exact scope 92 was already proven
UNSAFE at, live, this session. Pairwise, not transitive (each qualifying
pair becomes its own 2-member candidate — union-find over fuzzy scores
would wrongly chain A~B~C when A isn't really ~C). A numeric-mismatch
guard (`_numbers()`, comparing the set of digit-sequences in each name)
was added after the FIRST real dry run found a genuine false positive it
would otherwise have queued: "Вазна Стаклена Лин **30см**" vs "...**37см**"
scored 96 — two different real vase heights, not a duplicate — because
`token_sort_ratio` doesn't weight numeric tokens specially. That guard cut
the raw pair count from 2,565 to 327 on the real dataset. The remaining
327 still contain the SAME false-positive class already documented for
the rejected auto-merge attempt (roasted/unroasted, red/black, AA/AAA
battery sizes — adjective-only differences the scorer can't distinguish),
which is fine now: nothing auto-merges, the reviewer rejects those. Real
true positives confirmed live in the same run, e.g. "ЗЛАТО ПОЉЕ РЕЗАНЦИ..."
vs "ЗЛАТНО ПОЛЕ РЕЗАНЦИ..." (same product, brand name spelled slightly
differently by two chains, 95.52% — exactly the class of duplicate exact-
text matching can't catch). A size-less block (NULL unitType/sizeValue —
clothing, non-weighed goods) can collapse an entire category into one
giant bucket; `MAX_BLOCK_SIZE=300` skips (and counts) any block bigger
than that rather than doing wasted O(n²) comparison inside it.

## match_fino_images.py — per-brand-website product image matching, proof of concept 2026-09-05

Direct follow-up to the pazarluk.mk image-sourcing investigation in this
session (see root `CLAUDE.md`'s Products section / this session's own
discussion): rather than an image-search API, this tries pulling real
photos directly from a brand's OWN website for brands that have one
(`brands.websiteUrl`) — scoped to a single real brand ("Fino", a
cleaning/waste-management brand) as a feasibility test before deciding
whether to generalize.

**fino.eu has no sitemap and no product API** — category pages
(`/products-solutions/{category}/{sub}/`) are the only discoverable entry
points, found by hand off the site's own nav. **Real gap found live**:
those category pages' product-card carousel only shows a small curated
"featured" subset (19 products across all 13 category pages) — a real
product the user pointed at directly
(`green-life-easy-pack-35l-22pcs`) wasn't in that set at all, and isn't
guaranteed reachable by crawling either (a product page's own "related
products" widget doesn't reciprocally link every sibling — this one is a
genuine orphan in the site's link graph unless another page happens to
link to it). Fixed two ways: `scrape_fino_catalog()` is a real BFS crawl
(follow every `/products/{cat}/{slug}/` link found on ANY fetched page,
category or product, not just the curated carousel — this alone grew the
catalog from 19 to 33 real products), plus an explicit
`FINO_SEED_PRODUCT_PATHS` list for a confirmed-real product handed to the
script directly rather than assumed discoverable.

**fino.eu uses at least two different product-page templates, not one**
— confirmed live comparing two real product pages. Template A has a real
hero `<img class="swiper-lazy" ... alt="Name" data-src="/media/...">`,
cleanly distinguishable from the related-products carousel's own
thumbnails (which carry NO `alt` at all). Template B has no such hero
image at all — its real packaging photos only exist inside a "Use"
lightbox gallery (`<a class="swiper-slide swiper-lazy bg-img"
data-background="/media/...">`). The scraper tries template A first,
falls back to template B's gallery.

**Real bug found live picking from that gallery**: taking its first image
blindly gave THREE different Easy Pack sizes (35L/60L/120L) the exact
same image — a generic "compare all sizes" chart embedded identically in
every size variant's page, not a real per-size photo. Each size's own
`{size}-front-pack.jpg` photo is in the same gallery, just not first —
confirmed live per size (35l/60l/120l each have their own distinctly-
named front-pack file) — so the picker now prefers a `front-pack`
filename explicitly and skips the known-generic `size-claim`/
`group-photo` files even as a fallback.

Matching MK raw strings against the scraped English catalog uses an LLM
(`_SYSTEM_PROMPT` explicitly told to recognize localized marketing names —
"Титан Флекс" is "Tytan Flex", "Грин Лајф" is "Green Life" — a straight
text match won't catch these), instructed to return `null` rather than
guess when unsure. Real result on Fino's 36 legit rows (see below for the
4 that aren't legit): 15 confident matches, 21 left null — most of the
misses are specific MK pack-size/line variants (e.g. "Грin Лајф Класик
60Л 10пар.") that simply aren't among fino.eu's own ~33 showcased
products at all, not a matching failure.

**Real, unrelated data-quality bug found along the way, not by looking
for one**: 4 of "Fino"'s 40 `silver_products` rows are actually Pedigree
dog food/treats ("ДЕНТА СТАПЧИЊА ЗА КУЧИЊА ПЕДИГРИ" etc — no "Фино"
anywhere in the raw text), mismerged into the Fino brand by an upstream
brand-resolution error. Excluded from image-matching outright
(`KNOWN_BRAND_MISMATCH_RAW_SUBSTRINGS`) rather than risk attaching a
garbage-bag photo to a dog treat, and the brand itself is flagged via
`brands.checkRelatedProducts` (see services/api/CLAUDE.md's Brands admin
section) for a human to fix the actual mismerge separately — this script
only attaches images, it doesn't move products between brands.

Images are stored as the live `fino.eu` URL directly, not downloaded and
re-hosted — same "store the URL, not the bytes" pattern
`brands.logoUrl`/`imageUrl` already use for every other automated/
external image source in this codebase.

**Not generalized yet, deliberately** — this proved the mechanism works
for one real brand with a real e-commerce-shaped site, but per-site markup
varies enough (two templates on fino.eu ALONE) that a second brand's site
should be verified live the same way before assuming this script's
regexes transfer. Reuse the approach (BFS crawl + LLM name-matching +
"store the URL" convention), not the fino.eu-specific regexes, when
adding a second brand.

## audit_brands.py — brand-quality audit (duplicates/validity/consistency), 2026-09-06

Direct generalization of the manual Fino/Pedigree brand mismerge found
earlier this session (see match_fino_images.py's own section) — the user
asked to systematically check every brand, not just Fino, for the same
three failure classes. Three independent detector subcommands (same
philosophy as find_exact_duplicates.py/audit_brand_consistency.py —
report/flag, never auto-merge):

- **`duplicates`** — no LLM, `rapidfuzz.process.cdist` all-pairs on
  `brands.canonical_name` (fast enough unblocked at ~4k brands). A cheap
  score alone isn't reliable (real finding: "Monin" (French syrup) vs
  "Monini" (Italian olive oil) score 91 but are completely different
  companies) — `--verify` sends the fuzzy candidates to an LLM to split
  real duplicates from lookalikes. Real run: 90 candidates -> 15
  confirmed real duplicates (mostly punctuation/transliteration variants
  — "Др Еткер"/"Др. Еткер", "Фрути Јафа"/"Фрути Јаффа"), 75 correctly
  identified as distinct real brands.
- **`validity`** — LLM classifies whether a canonical_name is a real
  brand at all. Real run: **335 of 3,712 (~9%) flagged** — patterns
  found: author/book names extracted as "brand" (a chain apparently
  sells books and the pipeline treated author-as-brand — Paulo Coelho,
  J.D. Salinger, Достоевски), SKU/model codes, 2-3 letter abbreviation
  fragments, and generic MK/SR words (holidays, grape varieties, shapes).
- **`consistency`** — the real generalization: for every brand with 2+
  distinct listings across BOTH silver_products and catalog_products,
  asks an LLM whether every listing really belongs to that brand. Real
  run: **139 of 2,830 checked brands flagged.**

**Real, hand-verified fixes applied from the consistency run (not
auto-applied — each was checked against the actual row data before
touching anything, since some flags turned out to be false positives)**:
Rio Caffe's 4 "КАФЕ ЛАВАЗА..." listings turned out to be genuinely
Rio Caffe's own Lavazza-*system*-compatible capsules (canonical_name
already correctly said "Rio Caffe", raw text just names the compatible
system) — left alone. Real mismatches fixed by moving rows to the
correct (existing-or-newly-created) brand, port of the same
`get_or_create_brand()`/regexp-prefix-fix pattern
build_silver_products.py already uses: Nongshim's one Samyang noodle
listing -> new "Самјанг" brand; Mars's 7 Magnum ice-cream items (a
completely different manufacturer, Algida/Unilever) -> existing "Algida"
brand (one Utopia-line item -> the existing separate "Magnum Utopia"
brand); Tuborg's one Carlsberg beer listing -> existing "Carlsberg"
brand; Head & Shoulders' 2 "Monkey Shoulder" whisky listings -> new
brand; Elseve's 2 "L'Oreal Excellence" hair-dye listings -> new brand;
L'Oreal Men Expert's 3 anti-wrinkle-cream listings had a
canonical-name-only bug (wrongly said "L'Oreal Casting" despite
brand_id already correctly being Men Expert) -> canonical_name fixed,
no brand move needed; Kit Kat's 2 pet-food listings -> new "Kit-e-Kat"
brand (a real, different Purina brand, phonetically similar); President
(dairy)'s 6 Latin-spelled "PREZIDENT" stationery listings -> existing
"L.Prezident" brand; **Nena and Chipolino were MAJORITY-wrong, not
minority** — Nena's 17 "ВОДА МАЈА" water + 2 "ТАВА МАЈА" pan listings (a
real, different brand "Маја") outnumbered its 1 genuine bedspread item,
and Chipolino's 7 "ЖИТАРКИ ЧОКОЛИНО"/cereal listings (a real Podravka
brand, confirmed by other rows explicitly saying "Chipolino Подравка")
outnumbered its 1 genuine baby-stroller item — both split, majority
moved to a new correctly-named brand, the genuine single item kept under
the original brand id; Diplomático's 1 Stolichnaya vodka listing ->
existing "Stolichnaya" brand; Dettol's 1 Denim deodorant listing ->
existing "Denim" brand.

**False positives worth remembering — don't trust a "brand's entire
listing flagged" result at face value.** Several brands got their WHOLE
listing flagged, which in every checked case meant the model over-
corrected on a genuinely diverse single manufacturer rather than finding
a real mismatch: Swisslie (30 items, all consistently branded — a
confectioner with a wide real product range), Perwol (18 cleaning
items, all consistently branded), Gordon's (mostly real gin variant
names), Kraš (a real company making both meat and confectionery), Fanta
(a real, distinct MK cooking-sauce brand unrelated to Coca-Cola's soda —
internally consistent, misflagged only because the model recognized the
global "Fanta" name). Left alone. **Lesson for any future run of this
script**: verify a flagged brand's real row data (not just the LLM's
outlier list) before moving anything — a "whole brand flagged" result is
a stronger signal of audit over-reach than of a real bug, while a
partial flag (most rows one brand, a minority genuinely different) is
the pattern worth acting on.

**Still open, not auto-fixed — genuinely ambiguous, left for manual
review**: "Kent" mixed a Ken fashion doll with a pet-hair-removal glove
(unclear if two coincidentally-"Кент"-labeled products or one real
mismatch); a Coca-Cola-brand bubble-soap toy and a "Mach 3"-brand
bubble-soap toy (raw text "МЕЧ"/bear, likely a phonetic Мач/Меч mixup)
both lack any clear correct target brand — better left null/flagged than
guessed.

## match_image_search.py / detect_watermarks.py — image sourcing via search, not per-site scraping, 2026-09-06

Direct pivot away from match_brand_website_images.py's per-brand-website
scraping, after real live testing that session proved it doesn't scale:
Fino needed hand-tuned regexes and manually-seeded orphan pages; Nivea
needed the exact right subpage found by hand; Vitalia needed three
separate fixes (domcontentloaded-not-networkidle, unconditional scroll
before reading the DOM, a priority queue favoring `/product/` URLs over
category pages) before it worked at all; Dove and Бекутан never worked
even with a real headless browser and the correct URLs. Every brand that
worked needed its own multi-round investigation with no sign of
convergence toward "one script handles the rest."

**The pivot, from a live user observation**: searching Google in English
for a product (not the raw Macedonian Cyrillic text, and not trying to
find/scrape the brand's own website at all) surfaces correct real
retailer photos directly. Confirmed live via DuckDuckGo's image-search
endpoint (`duckduckgo.com/i.js` — a real endpoint their own web UI calls,
no API key or account needed): "Dove Advanced Deep Nourishing Shower Gel
400ml" returned genuine retailer packshots (Pharm24.gr, Gopuff) on the
first page. **This generalizes far beyond the 30 brands with a
`websiteUrl`** — it needs only the product's brand + name, so it applies
to any brand/product in the catalog, not just ones with a scrapable site.

Three-stage pipeline, same "wrong image is worse than none" discipline
as every other script in this pipeline:
1. **Translate** (batch LLM call, `TRANSLATE_CHUNK_SIZE=100`) — raw
   Macedonian Cyrillic -> a clean English search query (brand + product
   line/variant + size), using the model's own knowledge of the brand's
   real English naming rather than transliterating literally.
2. **Search** (no LLM, plain HTTP) — `ddg_image_search()`, one query per
   row, top `SEARCH_CANDIDATES=5` results (image_url + title).
3. **Verify** (batch LLM call, `VERIFY_CHUNK_SIZE=50`) — given the
   ORIGINAL raw text (not the translated query — the model's own brand
   knowledge works better against the authentic text) and the candidate
   titles, judge which candidate (if any) is confidently the same real
   product. Returns null rather than guessing when unsure.

**Real numbers, first live runs**: Dove 245/263 matched, Бекутан
193/239 (a smaller regional brand — much better than expected, since
the earlier single-query test with a generic un-branded query had
suggested this class of brand would do poorly), Nivea 208/761 so far
(partial — see rate-limit note below). Spot-checked by actually
downloading and viewing images, not just trusting plausible-looking
URLs — confirmed genuinely correct, real, high-quality retailer
packshots (e.g. Dove Men+Care Clean Comfort deo stick, Becutan Sun
Cream SPF50).

**Real bug found and fixed live, before any of the above numbers**:
`build_match_prompt`-style single-shot matching (this file's own
`match_brand_website_images.py` pattern, copied in a first draft of this
script) sent ALL of a brand's unmatched rows in one LLM request — Nivea
has 761. Gemini hit its `MAX_TOKENS` cap (32768) trying to return a
result for all 761, producing truncated/invalid JSON and losing the
ENTIRE brand's matches, not just the rows past the cutoff. Every other
LLM-batch script in this pipeline already chunks for exactly this
reason; this one now does too (`match_brand()`/`MATCH_CHUNK_SIZE=100`
equivalent — this script chunks at the translate stage, which
implicitly bounds every later stage too).

**Real cross-brand false positive found live, by spot-checking, not by
assumption**: "ЧАЈ ДЕТСКИ БЕКУТАН ЗА ДОБРА НОЌ 200Г" (Bekutan Good Night
Tea) matched to a real, correctly-categorized-and-sized product photo —
that was actually **Humana**-brand tea, a different company entirely.
The verify step let it through because category+size matched even
though the brand didn't. Fixed by making the verify prompt explicitly
name the target brand and explicitly call out "right category, wrong
brand" as its own rejection reason (a generic "is this the same
product" framing wasn't enough — the model needs to be told this
specific failure mode exists). The one already-written wrong match was
found and nulled out by hand before the fix, not left in.

**Real, separate data-quality bug surfaced by this pipeline, not caused
by it**: 25 `catalog_products` rows correctly had `brand_id` pointing to
Dove but their `canonical_name` text still read "Eco York ..." (e.g.
"Eco York Џentl Пампер 450мл" — a real Dove line, Gentle Pamper) — a
leftover artifact from before `services/api/CLAUDE.md`'s documented
"ДОВЕ resolved to the wrong brand Eco York" bug was fixed at the
brand-assignment level; the link got corrected back then but the
canonical_name text itself was never regenerated. Confirmed the LLM
match step wasn't actually fooled by this (it correctly used the
explicit "BRAND: Dove" context over the confusing embedded text — all 3
spot-checked matches were genuine Dove products), but the text itself
was still wrong and worth fixing on its own — `regexp_replace`'d the
"Eco York" prefix back to "Dove" for all 25 rows.

**Rate limits are the real bottleneck now, not matching quality** — both
Gemini and OpenRouter hit sustained 429s partway through Nivea's 761
rows (this pipeline issues far more LLM requests per brand than
match_brand_website_images.py ever did: one translate call AND one
verify call per 50-100 rows, vs. one scrape + one match call per
brand), consistent with this file's own already-documented experience
that both providers' free tiers are irregular/soft-throttled rather
than a clean quota. Confirmed live: switching providers mid-run doesn't
help when the SECOND provider is also already saturated from the same
session's earlier heavy usage — both failed back-to-back on the same
Nivea run. Budget for this by resuming later, not by assuming a
provider switch is always an escape hatch.

**detect_watermarks.py** — a real, separate quality problem this
pipeline surfaces that scraping a brand's own site never did: an
image-search result can be a real, correctly-matched product photo that
still has a third-party retailer's watermark stamped across it (found
live: a genuine Becutan baby-wipes photo from zegin.com.mk — a real MK
pharmacy site already known to this codebase — carries a diagonal,
repeated "ZEGIN" watermark tiled across the whole image). Uses Gemini's
vision input (`inline_data` image + text part on the same REST endpoint
`call_gemini()` already uses for text) to ask a real yes/no question per
image. Verified live against both a known-watermarked and a known-clean
image before trusting it at scale. Real run on Dove's 245 matched
images: 5 flagged and cleared (`image_url` nulled, not replaced with a
guess) before hitting the same rate-limit wall as the main pipeline.
**Not yet run at full scale for the same reason as above** — needs its
own LLM budget, separate from (and additional to) the match pipeline's
own translate/verify calls.

**Not yet applied to the gold layer, which is where it actually
belongs** — per the user's own framing 2026-09-06: this pipeline
currently writes directly to `silver_products`/`catalog_products`
(chain-scoped, one row per raw per-chain string), which means the SAME
real product gets independently translated/searched/verified once per
chain that sells it — wasted LLM/search cost, and a real risk of two
different chains' aliases for the identical product ending up with two
different (both maybe-correct, maybe-different) images. The gold layer
(cross-chain-matched canonical products — see root CLAUDE.md's
medallion-architecture note, not yet built) is the right place for this
once it exists: one image-search pass per real-world product instead of
per chain-alias. Worth re-scoping this whole pipeline to target it
directly rather than backfilling gold from silver's images after the
fact, once gold exists.

## audit_categories.py / generate_category_suggestions.py — category-accuracy audit + actionable suggestions, 2026-09-06/07

`audit_categories.py` is `audit_brands.py`'s category-quality sibling,
built at the user's own request ("im interested in how acurate are the
categories set") right after the brand-cleanup work: an LLM pass over
every subcategory with 1+ real listings (sampled up to
`SAMPLE_PER_CATEGORY=25` per category, across BOTH `silver_products` and
`catalog_products`), asking whether every sampled listing genuinely
belongs there. Same detector-only philosophy as `audit_brands.py`
consistency — flags, never moves anything. Only one subcommand,
`consistency` (no `duplicates`/`validity` analog — a subcategory being
duplicated or bogus is a taxonomy problem `categorize.py`'s own
consolidate passes already own, this is specifically about whether the
right PRODUCTS ended up in an otherwise-fine category).

**Real gap found live 2026-09-07, fixed the same day**: Gemini's free-tier
quota here is irregular enough that a single run typically only got
2-4 of the ~100 requests through before hitting sustained 429s — and
every retry restarted from request 1, re-checking (and re-paying for) the
SAME first ~45 categories every single time rather than making forward
progress. Fixed by adding `data/category_audit_progress.jsonl`, a
resume-tracking file: every category actually checked (regardless of
outcome) gets appended as one JSON line the moment its request completes,
and a later run's `remaining` set excludes anything already in it — so a
crash-and-retry cycle accumulates real progress instead of looping. Final
result, after many retries spread across a full day (quota reset, matches
this file's documented pattern elsewhere): **1,456/1,486 subcategories
checked, 457 flagged with at least one likely-misclassified listing,
1,531 outlier rows total.** Real examples caught: a cherry fruit filling
sitting in "Обработено сирење - намази" (Processed Cheese Spreads); a
Ceresit dehumidifier refill sitting in "Toilet Bowl Gel". Separately
flagged, not yet investigated: some raw strings feeding this audit carry
visible character-encoding corruption (`^ORAPI`, `MRE@A`, `BE@` — garbled
Cyrillic, seen in "Штипки"/clothespins samples) — a real upstream
parser/encoding bug in whichever chain produced them, not something this
audit script can or should paper over.

**Known unfixed bug, not hit hard enough to block the final run**:
`parse_response()` can throw `"list indices must be integers or slices,
not str"` when Gemini returns a bare JSON array instead of the requested
`{"results": [...]}` object — happened twice during the final run, both
non-fatal (that one chunk's categories just weren't recorded as checked,
naturally retried on the next invocation via the resume mechanism above).
Worth a real fix (accept either shape) if it starts happening more often.

`generate_category_suggestions.py` is the missing "so what do I do about
it" half — `audit_categories.py` only flags outlier RAW TEXT, with no
product row id and no idea what the correct category should be, so on its
own it isn't actionable. This script:

1. Reads `category_audit_progress.jsonl`'s flagged rows (1,531 outlier
   rows total, above).
2. Resolves each outlier's raw text back to a real row in EITHER
   `silver_products` (`raw_string`) or `catalog_products`
   (`canonical_name`) — a raw string can resolve to more than one row
   (sold identically-worded at more than one chain), and a small number
   (4 of 1,531 in the real run) no longer resolve at all (the underlying
   data moved on since the audit ran) — skipped, not an error.
3. Classifies each resolved product against the EXISTING subcategory
   taxonomy by reusing `categorize.py`'s classify-products machinery
   directly (`load_subcategories`/`build_classify_prompt`/
   `parse_classify_response`/`_CLASSIFY_SYSTEM_PROMPT`/`trim_existing`) —
   this is exactly the same "pick the best-fitting existing subcategory,
   by product name alone" problem `classify_products()` already solves
   for uncategorized products, just applied to already-categorized-but-
   probably-wrong ones instead of uncategorized ones. Deliberately does
   NOT write a second, parallel classification prompt.
4. Queues one `category_review_candidates` row (see
   `services/api/CLAUDE.md`'s "Category review" section) per ACCEPTED
   suggestion — accepted means the classifier both returned a category AND
   that id is one it was actually and validly shown (never trust an
   LLM-provided id blindly, same hallucination guard `categorize.py`'s own
   `get_or_create_main_category()`/`classify_products()` already use) AND
   it differs from the product's CURRENT category (the same category back
   means the classifier disagrees with the audit's own flag — not a
   useful suggestion, silently skipped rather than queued).

Idempotent — skips a product that already has ANY
`category_review_candidates` row regardless of status, same
"don't re-flag something already queued/reviewed" discipline
`find_exact_duplicates.py`'s `already_queued()` uses for
`merge_candidates`. Commits per chunk (100 products/request, same
`CLASSIFY_PRODUCTS_CHUNK`-style batch size as `categorize.py`), not once
at the end — see root `CLAUDE.md`'s snapshot discipline.

**Real run, 2026-09-07, no rate-limiting hit at all** (ran the same day
quota had reset — see the note above): of 1,528 resolvable outlier
products, **315 candidates queued**, 21 where the classifier actually
agreed with the current category (audit's flag didn't hold up, correctly
skipped), and 1,192 with no confidently-fitting existing subcategory
shown — the largest bucket, a direct consequence of `trim_existing()`
capping the shown subcategory list at `MAX_EXISTING_SHOWN=60` per request:
a 100-product chunk spanning many genuinely different real categories only
gets to show ~60 of the ~1,500 total subcategories, so the textually-
correct one is sometimes just not on the list. Same known limitation
`categorize.py`'s own `classify_products()` already documents living
with, not a new problem this script introduces — worth revisiting (a
smaller chunk size, or per-product rather than per-batch relevance
ranking) if the "no fit" rate turns out to matter once more of the queue
gets processed. Spot-checked a random sample of the 315 directly in
Postgres — every one inspected was a genuine improvement, e.g. a fruit
juice under "Чаши за сок" (Cups for Juice) correctly suggested to
"Негазиран сок" (Non-carbonated Juice); a banana under "Чаршави"
(Bedsheets) correctly suggested to "Свежо овошје" (Fresh Fruit).

Run:
```
uv run audit_categories.py consistency --provider gemini
uv run generate_category_suggestions.py --provider gemini
uv run generate_category_suggestions.py --provider gemini --limit 50   # smaller test run
```

## backfill_brand_images_from_website.py — logoUrl from an already-trusted website_url, 2026-09-09

A narrower, cheaper sibling of `brand_logos.py`: 598 brands already have
`website_url` set (real coverage check that day: only 35 had `image_url`,
362 had no `logo_url` at all) — this script needs no LLM domain-guessing
call at all, since the domain is already trusted; it just fetches the
stored page directly and looks for a real logo image on it.

**Scope narrowed live by the user's own corrections, same session**: the
first cut reused `brand_logos.py`'s own og:image-first approach and
found genuine false positives by eye almost immediately — Alkaloid's
og:image was a stale investor-relations "Operating Results" financial
chart (a small real logo sat in the corner, easily missed at a glance);
"Stitch" (a product line sold at a stationery chain) resolved to the
CHAIN's own "ГРАФОТЕКС" logo, wrong brand entirely; "7 Дејс Бейк"
resolved to a busy promotional campaign graphic (a person in sunglasses,
ad copy) with the real logo as one small badge among many elements. All
three passed a dimension check AND a first-cut "is this genuinely about
the brand" vision check — proving dimension + loose content-relevance
isn't enough, the same "wrong image worse than none" lesson this
codebase has hit repeatedly elsewhere (Fanta/Target/Gala in
`audit_brands.py`'s section, the Бекутан/Humana mixup in
`match_image_search.py`'s section). Fixed by re-scoping to specifically
target LOGO images and writing `logoUrl` (not `imageUrl`) — per the
user's own framing: "images should be the brand name only", "get images
that have the brand name and it isn't cut off", "just high rez of the
logo name".

**Extraction order**: (1) `<img>` tags whose class/id/alt mentions "logo"
(BeautifulSoup, not regex — handles arbitrary attribute order/quoting)
— the page's own markup pointing at its real header/nav brand mark, the
most reliable signal available; (2) og:image/twitter:image meta tags,
fallback only. Both resolved via `urljoin` against the page's own final
URL (post-redirect), not a hand-reconstructed domain — some website_urls
are already deep product pages (e.g. an Agrokrem row points at
swisslion.com.mk's own product page), so reconstructing `https://
{domain}` by hand would silently drop the real path.

**Dimension check doesn't require both sides above the threshold** — a
real logo/wordmark is usually wide and short (e.g. 800x200), not square;
requires only the LARGER side >= `--min-dimension` (300px default) and
the SMALLER side >= a much lower floor (60px, rules out degenerate
strip-shaped images) rather than the "both >= 300" rule the first cut
used, which would have rejected a perfectly good banner logo.

**Vision-verify has no --no-verify escape hatch** (unlike
`populate_brand_web_presence.py`'s optional verify) — every one of the
three real false positives above passed dimension checks cleanly; only
content judgment catches them. The prompt explicitly requires the full
brand name uncropped, the logo as the image's main subject (not a small
element in a bigger scene), and explicitly rejects "right page, wrong
brand" (a retailer's own logo when the target is a product line it
sells — the exact Stitch/Grafoteks failure).

**Real bug found live, same session**: an `<img>` tag's `src` can be a
`data:image/...;base64,...` inline URI (seen live on a small logo
fallback rendered inline rather than as a real file) — `urljoin` doesn't
error on it, but `httpx` does (`unknown url type`) when the "resolved
URL" is handed to `client.get()`. Fixed by skipping any `src` starting
with `data:` during extraction, before it ever reaches a fetch.

**Second real bug found live during the actual full run** (360 brands,
launched right after the 10-brand verification above): a real candidate
resolved to a `scontent.*.fbcdn.net` URL (Facebook's CDN, embedded
directly in a brand's own site) — Facebook/Instagram CDN URLs are signed
with an expiry (`oe=` param) and go dead in days/weeks, which is worse
than storing nothing under this codebase's "store the URL, not the
bytes" convention (that convention assumes the URL stays valid
indefinitely). Fixed by `_is_ephemeral_url()` excluding `fbcdn.net`/
`cdninstagram.com` hosts from candidates outright, in both extraction
functions — applied mid-run; the one brand already written with a
Facebook URL before the fix needs a manual `--like` re-run once the main
pass finishes.

Verified live on a real 10-brand slice before trusting it further: 2
genuine, correct, high-res, uncropped logos found (Пекабеско, Fructal —
both spot-checked by eye, real clean logo marks with the tree-and-1945
Fructal wordmark and the chef's-hat Пекабеско mark, nothing cropped);
the rest correctly returned nothing rather than a wrong guess (Kraš's
previously-good og:image round mark, found under the old looser check,
didn't clear the stricter re-verify this time — logged as a real,
accepted tradeoff of the stricter prompt, not a regression to chase).

Run:
```
uv run backfill_brand_images_from_website.py --dry-run
uv run backfill_brand_images_from_website.py --by-product-count
uv run backfill_brand_images_from_website.py --like "Fructal"
```

## generate_brand_descriptions.py — brands.description backfill, 2026-09-10

New column (`brands.description`, plain `text`, migration
`0027_slow_karma.sql` in `services/api/drizzle/`) at the user's own
request, deliberately scoped by them to only brands that already have
`websiteUrl` set — no domain-guessing here, reuses the same
already-trusted-URL pattern `backfill_brand_images_from_website.py`
established: fetch the brand's own site directly, no LLM call needed just
to find it.

Per-brand: fetches `website_url`, strips HTML to visible text
(`extract_page_text()` — strips `<script>`/`<style>` first, then
`BeautifulSoup.get_text()`, truncated to `PAGE_TEXT_CHARS=2500`), and
pairs it with a sample of the brand's own real catalog products
(`brand_sample_products()`, same pattern `populate_brand_web_presence.py`'s
verify step already uses). Both are shown to the LLM together —
deliberately, not page text alone: a brand's homepage is often generic
corporate boilerplate ("proud family company, oldest tradition...") that
says nothing about what it actually sells, while the real product sample
anchors the description in what this catalog actually needs it for.
Batches `BRAND_CHUNK=8` brands' worth of extracted text per LLM request
rather than one request per brand (562+ individual requests would be the
alternative) — same request-count discipline every other batch-LLM
script in this file already follows.

System prompt explicitly forbids inventing facts (founding dates, awards,
ownership claims) not supported by the given text, and explicitly asks
for an empty string rather than a guess when the input is too thin to
say anything meaningful — same "wrong is worse than none" discipline
this whole file's brand/image work already holds to.

Verified live on a real 6-brand slice before the full run: Nivea,
Podravka, Виталиа, Dove, Garnier, Виoлета all got genuinely accurate,
appropriately-hedged descriptions (e.g. Podravka correctly identified as
Croatian, multi-category — food/agriculture/pharma — not just "a food
brand"; Виталиа correctly captured as a health-food brand with
diet/gluten-free/keto lines, not generic "food company" boilerplate).

Run:
```
uv run generate_brand_descriptions.py --dry-run
uv run generate_brand_descriptions.py --provider openrouter --by-product-count
uv run generate_brand_descriptions.py --provider openrouter --like Nivea
```

## populate_brand_web_presence.py — first real `--field website` test batch, 2026-09-10

The script itself was built and run once before (2026-09-06/07/08, see its
own module docstring for the SKU-code/`target.com`/nondeterminism failure
classes already found and fixed by then) but hadn't been re-run against
the current backlog. **2,802 of 3,435 brands have no `website_url`** — a
20-brand `--by-product-count` test batch (highest-impact-first, same
ordering `/admin/brands` uses) found **2/20 (10%)**, the rest correctly
returned `null` rather than a guess (spot-checked a few of the nulls by
hand — Perex/ЛАГУНА/Hello Kitty's real DuckDuckGo candidates were all
Пазарлук.мк listings, unrelated Cyrillic-homonym companies, or licensor
merch sites, none a genuine official site, so `null` was the right call).

**One of the two "found" results was a real, confirmed false positive —
found by manually spot-checking via a live page fetch, not by the
pipeline's own verify step (which is exactly the failure class the
module's own docstring already documents, just a fresh live instance of
it).** "Мартинели" — a Macedonian deli-meats brand (real products:
"БУЏОЛА МАРТИНЕЛИ ИСТАРСКА СЛАЈС", "КОЛБАС МАРТИНЕЛИ СО ТАРТУФИ",
"ЛОСОС МАРТИНЕЛИ ЛАДНО ДИМЕН" — cured meat/cold-smoked salmon) — was
matched to `martineli.com`, an unrelated Bulgarian furniture/interior-
design company (confirmed live by fetching the page directly: "MARTINELI
... specializing in import and sale of furniture, sanitary porcelain,
flooring..."). The product-grounded verify prompt (real product names
shown alongside each candidate, specifically added after the earlier
`target.com`/"Таргет" incident) still didn't catch this one — a same-
script-name Bulgarian furniture company was apparently a close enough
textual match to slip through. Nulled out by hand
(`update brands set website_url = null where canonical_name = 'Мартинели'`).
The other find, "Бамби" -> `bambi.rs`, was verified correct (Coca-Cola
HBC-owned Serbian confectionery, makers of Plazma biscuits — matches
"БИСКВИТ БАМБИ ПЛАЗМА..." exactly).

**Lesson, consistent with `audit_existing()`'s own already-documented
LLM-nondeterminism caveat**: even the product-grounded verify step isn't
reliable enough to trust a `website` write unattended at scale — spot-check
a sample of any future batch's real "found" results by actually fetching
the candidate page, the same way this session did, rather than trusting a
non-null result as final. A larger run should budget for this as a manual
review pass afterward (or route through `--audit-existing` periodically),
not assume the verify step alone is sufficient.

**A second, much more common false-positive class found running several
more 20-brand batches the same session, real and systemic, not a one-off
like Мартинели above: DuckDuckGo very often surfaces one of THIS PROJECT'S
OWN tracked retail chains' pages (`kam.com.mk`'s per-manufacturer listing
page, `vero.com.mk`'s own product page) as the top result for a brand that
chain happens to sell — and the product-grounded verify step accepts it,
because the page genuinely does list that brand's real products (the exact
thing the verify prompt was told to check for). It's still categorically
the wrong kind of URL: a retailer's own page about a brand is never that
brand's own official site, even when the brand is a private-label/exists
only at that one chain. **27 brands found with this bug across several
batches** (`Spirit One`, `LeBon`, `Saluti`, `Алпико`, `Илиос`, `Rancho`,
`Чардак`, `Fiesta`, `Lalin`, `Milord`, `Bella Farm`, `Ома`, `Клинко`,
`Delta`, `Trofinko`, `Dvopek Papadopoulos`, `Grande`, `Amia`, `Рио`,
`Galaxy`, `Mitikal`, `Каза Кам`, and even the two chain-eponymous brands
`Vero`/`Камко` themselves — all nulled, no exception made even for the
private-label case, matching this pipeline's "don't guess, prefer null"
discipline elsewhere). Two bare `facebook.com/share/...` links (an
ephemeral share-redirect, not even a stable Page URL) were caught the same
sweep and nulled too. Fixed at the source, not just cleaned up by hand:
`_EXCLUDED_WEBSITE_HOSTS` in `populate_brand_web_presence.py` filters
`ddg_web_search()`'s own results against every tracked chain domain (from
`adapters/*.py`: `kam.com.mk`, `vero.com.mk`, `kipper.mk`,
`ramstore.com.mk`, `stokomak`/`proverkanaceni.mk`, `zur.mk`, `dim.mk`,
`spar.mk`), BEFORE a candidate ever reaches the LLM verify step — cheaper
and more reliable than hoping the verify prompt catches it after the
fact, the same "filter candidates before they reach the model" shape
`backfill_brand_images_from_website.py`'s `_is_ephemeral_url()`
(fbcdn.net/cdninstagram.com) already established for a different field.
Swept and nulled the existing 27 directly in Postgres in the same
session, rather than waiting for a future `--audit-existing` pass to
catch them (that flag is website-only already, but hadn't been extended
to recognize this specific pattern before the direct-filter fix above
made it moot for new runs).

**A `facebook.com/share/...` blanket exclusion was ALSO added in that
same sweep, then reverted the same session — a real overcorrection worth
remembering.** Two of the 27 (`Кроко`, `Гроздановски`) were Facebook
share-links, assumed wrong purely because the URL SHAPE looked ephemeral
(no content check at the time). The user later pointed at one of them
directly and asked to double-check it — fetching it showed "Гроздановски
Месна Индустрија" ("Grozdanovski Meat Industry"), an exact match to the
brand's real products (smoked ham, sausages). Checking the other
(`Кроко`, a cracker brand) the same way showed a page titled "Nimeks |
Skopje" — which looked like a miss until a real web search confirmed the
manufacturer's own legal name is "S.C. CROCO NIMEKS ДОО": Nimeks IS the
company, just filed under its corporate name rather than the consumer
brand name. **Both were genuinely correct matches the original DDG+LLM
pipeline got right, wrongly discarded by a pattern-based exclusion that
was never itself content-checked.** Restored both, and removed the
`facebook.com/share/` clause from `_EXCLUDED_WEBSITE_HOSTS` entirely —
unlike the retailer-domain case (which really is categorically wrong
every time, verified across many real examples), a share-link's URL
shape alone says nothing about correctness; only fetching the actual
content does. Lesson for extending this exclusion list in the future:
verify a NEW pattern is categorically wrong by checking real content
first, the same discipline this whole pipeline already applies to
individual candidate matches — don't extend a domain-shaped heuristic to
a URL-shaped one without that same check.

**A third real false positive found via `generate_brand_descriptions.py`'s
output, not by directly auditing `website_url`** — worth noting since it
shows an LLM-written description can itself be the tell. Running
descriptions for the 41 brands that had a `website_url` but no
`description` yet, "Yogo" came back describing a "vitamin- and
mineral-fortified dairy beverage... distributed from Kinshasa, Democratic
Republic of the Congo" — implausible for a brand whose real
`silver_products` rows are all "ЈОГУРТ ЈОГОБЕЛА..."/"СИРЕЊЕ ЈОГО..."
(Jogobela-brand yogurt, Јого-brand sheep cheese, both Balkan dairy).
`website_url` was `yogordc.com/en` — confirmed live by fetching it: a
real company, "Yogo by Swissta," genuinely headquartered in Kinshasa,
with zero connection to the Balkan dairy brand — the exact "coincidental
name collision" failure class this file already documents repeatedly
(Target/target.com, Мартинели/martineli.com above), just caught this
time because the resulting DESCRIPTION read as implausible rather than
by auditing the URL directly. Both `website_url` and the bad
`description` nulled out together. Worth remembering as a cheap
secondary signal: a website_url worth double-checking often produces a
description that doesn't match the brand's own real products, even when
the URL itself looks plausible enough to have passed verification.

**A fourth real finding, a different failure class from the three false
positives above — a genuinely CONFLATED brand, not a wrong URL.** Working
through the missing-`website_url` list by hand (brand + main category,
manually, after DuckDuckGo's own rate-limit made the automated
`populate_brand_web_presence.py` pass impractical to keep running), "Лукс"
(71 total rows: 44 `silver_products` + 27 `catalog_products`) turned out to
be two unrelated things merged under one brand row: only 10 rows (6 + 4)
are the real global Unilever "Lux" shower gel ("ГЕЛ ЗА ТУШИРАЊЕ ЛУКС
ВЕЛВЕТ ЈАСМИН 600МЛ" etc — confirmed against Unilever's own site, which
lists a real "Lux Magical Orchid" shower gel matching one of the exact raw
strings here); the other 61 are generic "ЛУКС"/"deluxe"-labeled
notebooks, plastic food boxes, clothes hangers, a pet leash, kitchen
gadgets — "Лукс" there is a generic quality-tier label reused across
unrelated cheap goods, not one identifiable company. Same "majority
genuinely different from a minority" shape `audit_brands.py`'s own
Nena/Chipolino findings already document, just caught by hand here
instead of that script's LLM consistency pass. Fixed by `UPDATE ...
SET brand_id = NULL` on the 61 non-shower-gel rows in both tables
(matched by `raw_string`/`canonical_name` NOT containing "туширање"/
"сапун" or "600ml" respectively) — unbranding rather than moving them to
a new brand, since there's no single real company to move them to; the
remaining 10 rows under "Лукс" got `website_url` set to Unilever's real
Lux brand page. No hard delete anywhere, same discipline
`catalog-admin`'s "remove item" endpoint already holds to — this is a
reassignment, fully reversible. **Worth checking for the same shape
(a small minority of rows being the real branded product, a majority
being a generic reused label) on any other brand whose product mix looks
inconsistent across categories** — the tell here was the brand's main
category showing "office/school supplies" while a real product sample
showed shower gel, clearly two different things sharing one row.

**A fifth finding, same session, a worse case of the "Лукс" conflation
above — not one generic label bundling one real brand with unrelated
goods, but one generic label bundling FOUR real, distinct companies
together.** "Копан Голд" (22 rows: 21 `catalog_products` + 1
`silver_products`, "office/school supplies" hadn't even been its real
category — meat) turned out to be "копан" (chicken drumstick cut) +
"голд" (a generic quality-tier word), with the actual producer named
inline in most raw strings: 5 rows said "перутнина"/"перут." (Perutnina
Ptuj, already an existing brand row), 6 said "цекин" (Cekin, Vindija's
own chicken line, already existing), 3 said "виндија"/"виндон" (Vindija's
turkey line — no existing brand row, so one was created, `website_url`
`vindija.hr`), 1 said "Ана ком" (a real, verified company — "the largest
importer of frozen chicken products in North Macedonia," `anakom.mk` — a
new brand row), and the remaining 7 (unclear abbreviations like "мади",
unconfirmed names like "Јона"/"Слога", or no producer named at all) were
unbranded (`brand_id = NULL`) rather than guessed. Reassigned all 22 by
exact row id, verified counts matched exactly before deleting the
now-empty "Копан Голд" row itself — which needed `brand_aliases` cleaned
up first (`raw_text` "Копан Голд"/"Копан" rows pointing at it) since that
table's FK isn't `onDelete: 'set null'`/`cascade`, unlike some of this
codebase's other join tables (see catalog-admin's own merge-related FK
notes) — a real, if small, FK-ordering gotcha worth remembering for any
future brand deletion, not just a reassignment. **General lesson,
reusable for any future brand review**: a brand whose real product
samples span multiple visibly different named producers, or whose main
category doesn't match a quick reality-check of its actual raw text
(this one's dominant category was "office/school supplies" despite every
real product being meat), is a strong signal to check `catalog_products`
as well as `silver_products` before proposing a single website_url — the
first (wrong) instinct here was to reassign the whole brand to
"Пекабеско" based on the 1 `silver_products` row alone, before checking
`catalog_products` revealed a completely different, much bigger picture.

**A sixth, smaller conflation found the same way**: "Хоп" (19 rows) turned
out to be two unrelated products whose raw text just happens to share a
prefix — "Хопс" (wet wipes, 6 rows, no real producer ever found) and
"Хопла" (a real Italian brand, Trevalli Cooperlat's "Hoplà" vegetable
cooking/whipping cream — confirmed via an exact flavor match, "Hoplà for
whipping WITH SUGAR" = "ХОПЛА СО ШЕЌЕР", 12 rows, `website_url`
`hopla.it/en/`), plus one genuinely unclear row ("Хоп Црвено Екстра
330ml") left unbranded rather than guessed into either group. Same
split-and-delete pattern as "Лукс"/"Копан Голд" above — create the real
brand, reassign by exact row id, unbrand what can't be confirmed, delete
the empty shell brand (cleaning its `brand_aliases` rows first).

## Gold-product image sourcing — manual pass, 2026-09-18, R2 migration in progress

`match_gold_images.py` (`target_rows()`/`write_image()`, cross-chain-only by
default — see its own module docstring) is the automated LLM pipeline
(translate -> DuckDuckGo image search -> verify), but it has never
successfully run at scale in practice: both Gemini and OpenRouter were
quota-exhausted every time it was attempted. **All 52 gold_products images
that exist as of this writing were sourced manually instead** — Claude's own
WebSearch/WebFetch, or `ddg_image_search()` from `match_image_search.py`
called directly, followed by downloading each candidate and visually
inspecting it before accepting. This is slow (a few products per pass) but
far more reliable than trusting an LLM's text-only judgement of a product
photo — real rejected-candidate patterns worth remembering for future
passes:

- **Multi-pack bundle vs. single-unit mismatch** — retailer photos
  frequently show a "Pack of 4"/"LOT x3" bundle when a single-unit photo is
  needed, or vice versa (e.g. Tuc Crackers 3x100g set vs. a single 100g
  pack; Palmolive 750ml single bottle vs. an Amazon 4-pack bundle shot).
  Only visual inspection catches this — the title alone isn't reliable.
- **Wrong regional variant/tier** — searching in English/international
  terms often surfaces a different region's packaging or a different
  product tier than what MK actually stocks (Veet "Professional" tier vs.
  plain; Nestle Corn Flakes' Asian "Econo Pack" vs. standard EU box).
  Searching in Macedonian/Cyrillic and targeting real MK or Balkan-regional
  retailer sites directly (bigshop.mk, pazarluk.mk, marketonline.mk,
  paket.mk, kam.com.mk, cenoteka.rs, dm.rs) consistently produces
  higher-confidence matches than generic English search.
- **Cigarette listings on MK retailer sites use a generic warning
  placeholder, not a real pack photo** — found live checking a "Lucky
  Strike Апsajzed/Upsized Red 20/1" match: bigshop.mk's own "Lucky Strike
  20/1 Red" product image turned out to be just the generic Macedonian
  health-warning box ("Пушењето е штетно за вас и за луѓето околу вас"),
  reused across every cigarette listing on the site — not a real pack
  photo at all (likely a tobacco-advertising-restriction workaround on the
  retailer's end, not specific to this one product). International
  retailer photos exist for Lucky Strike but couldn't be confirmed to be
  the same regional pack format ("Upsized" isn't a format name that turned
  up confirmed anywhere) — left unmatched rather than guess. **General
  takeaway: don't assume a chain's own product photo is real without
  checking it — for a whole product category (tobacco), it may
  structurally never be.**
- **A chain's own site image can still be wrong** — KAM's own product photo
  for a "СИРУП ОД УРМА" (date syrup) listing turned out to be a completely
  different brand ("Lux Nuts", not the raw text's "Bako") — a chain's own
  CMS-hosted image is a strong signal but not infallible; still verify the
  brand name printed on the pack, not just the source's trustworthiness.
- **gs1katalog.mk (Macedonia's GS1 barcode registry)** — a genuinely useful
  fallback for real, barcode-registered MK products with no photo anywhere
  else (a KAM 90ml mayo food-service sachet, never individually
  photographed by any retailer or the manufacturer's own site). Lookup is
  by GTIN only (`GTINPrikaz.aspx?GTIN=<barcode>`, image at
  `slikiProizvodi/<barcode>.png`, 302-redirects) — not searchable by name,
  so only useful when `silver_products.barcode` is already known.

**Storage: external URL was the original approach, now moving to
Cloudflare R2** — every image was first stored as the sourced retailer's
own URL directly in `gold_products.image_url` (matching this repo's
established "store the URL, not the bytes" convention for
`brands.logoUrl`/`imageUrl`/`products.imageUrl`). The user decided
2026-09-18 to move to re-hosting on Cloudflare R2 instead (so the app isn't
dependent on external URLs staying alive), but R2 credentials weren't set
up yet at that point — `download_gold_images.py` was built as the
intermediate step: downloads every `gold_products.image_url` to
`../../data/gold_product_images/<gold_product_id>.<ext>` (gitignored,
idempotent — skips any id that already has a local file regardless of
extension), so image-sourcing isn't blocked on R2 setup, and so the upload
step doesn't have to re-fetch from external (sometimes slow/rate-limited)
retailer URLs a second time. **`upload_gold_images_to_r2.py` (uploads the
local files to R2 and rewrites `image_url` to the R2 public URL) is not
built yet** — waiting on the user to create an R2 bucket + API token and
fill in `R2_ACCOUNT_ID`/`R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`/
`R2_BUCKET_NAME`/`R2_PUBLIC_BASE_URL` in `services/ingest/.env` (template
in `.env.example`). Once that script exists and runs, re-check this note —
`image_url` will no longer be an external retailer URL for gold_products
specifically, a deliberate divergence from the brands/products convention
above, worth not assuming still holds without checking.

## `trim_existing()`'s fuzzy scoring never transliterated script — real, high-impact category/gold-merge quality bug, 2026-09-24

Found by digging into a real quality complaint, not by inspection: a
category-backfill spot-check kept surfacing the same recurring pattern
(T-shirts and caps landing in "Women's Underwear Spring-Summer") plus a
handful of outright-wrong ones (a pepper spice → "bottle cooler", an
energy drink → "non-food other", a whiskey bottle → "cups for water").
Traced to the root cause: `categorize.py`'s `trim_existing()` (which caps
the ~1,614-subcategory taxonomy down to `MAX_EXISTING_SHOWN=60` per
request, ranked by `rapidfuzz.fuzz.token_set_ratio` relevance to the
current chunk's own raw text) never normalized script before scoring.
Confirmed live: a raw string like `"MAICA ЖENSKA PEPERMINT"` (Latin
transliteration, very common from ramstore/spar) scored a flat **0.0**
against its own genuinely-correct category `"Маица"` (Cyrillic,
"T-shirt") — literally zero character overlap at the codepoint level —
while scoring **18.2** against the completely unrelated `"Car Engine
Accessories"`, purely from incidental shared Latin letters. The
genuinely-correct category was being silently excluded from the shown
candidate list on every Latin-script raw string, while irrelevant ones
were included instead — the model was never given the right answer to
choose, on a large and common fraction of this corpus. Applying
`brand_logos.py`'s existing `cyrillic_to_latin()` (the same
transliteration `audit_silver_products.py`'s grounding check already
relies on) before scoring turned that same 0.0 into a perfect **100.0**.
Verified live with the real failing example: "Маица" and "Женска облека"
(Women's general clothing) both now correctly appear in the trimmed
candidate list for that raw string, where neither did before.

**The exact same bug, same root cause, existed in a second, independent
`trim_existing()` in `build_gold_products.py`** (candidate-trimming for
cross-chain-merge groups, `canonical_name` vs. raw `item.raw_string`) —
same shape (score raw item text against a Cyrillic display name), same
exposure, fixed the same way. Neither file's `trim_existing()` shared any
code before this — each carries its own now-identical `_script_normalize()`
helper rather than a forced-shared abstraction across genuinely different
call shapes (one scores `(id, name)` tuples for subcategories, the other
scores `ExistingGoldProduct` dataclass instances) — same "duplicate a
small helper rather than force an awkward shared shape" precedent
`categorize.py`'s own module docstring already sets for
`CategoryCluster`/`parse_category_response` vs. `llm_match.py`'s
`Cluster`/`parse_response`.

**Practical implication — this generalizes past the clothing pattern
that surfaced it.** Any script in this file that fuzzy-scores a raw,
often-Latin-transliterated string against a Cyrillic display name (a
category, a brand, a canonical product name) for relevance-ranking
purposes has the same exposure unless it already normalizes script
first — `audit_silver_products.py`'s own grounding check already does
this correctly (that's where `cyrillic_to_latin()` was borrowed from
for this fix); worth auditing any FUTURE fuzzy-relevance-ranking
function added to this directory for the same gap before it ships,
rather than rediscovering this live again. **Not yet re-run against the
full corpus** — this fixes the mechanism going forward; the ~19,600
still-NULL category rows and the not-yet-attempted gold cross-chain-merge
pass will both benefit on their next real run, but rows already
mis-classified under the old, unnormalized ranking are not automatically
corrected — would need a fresh audit pass (same shape as
`generate_category_suggestions.py`'s existing flagged-outlier
re-classification) to find and fix those retroactively.

## Comparison scope — non-food stops at silver, 2026-09-24

User decision (see root `CLAUDE.md`'s "What this is"): the app compares food
and the everyday supermarket basket. `categorize.OUT_OF_SCOPE_MAIN_CATEGORIES`
lists the 7 main departments that stop at `silver_products` (clothing,
office, toys, furniture/decor, kitchen & yard, automotive, "Other" —
electronics was briefly on the list and moved back in by the user the same
day; 21 electronics rows that had already been given department-only
categories were reset to null so they get a real subcategory); `out_of_scope_main_ids()` resolves them and raises if one was
renamed. How each pass applies it:
- **Classify** (`classify_products_two_stage()`, used by both
  `build_silver_products.py` and `backfill_silver_categories.py`): every
  product still gets a department in stage A — that's how food vs non-food
  is decided — but an out-of-scope product skips stage B and gets the
  department id itself as `category_id`. Deliberately not left null: a null
  row is re-classified by every future backfill run, spending quota forever.
  So a `silver_products.category_id` can now point at a MAIN category, for
  out-of-scope rows only.
- **Gold cross-chain merge** (`single_chain_gold_products()`, also feeding
  `find_fuzzy_duplicates.py`): excludes gold products whose category's
  department is out of scope. Measured the day it landed: 35,773 -> 21,405
  candidates, 1,324 -> 755 requests.
- **`backfill_silver_brands.py`** (2026-09-26): skips rows whose category
  (or its department) is out of scope; NULL-category rows stay in.
- **Not yet applied**: the image scripts still process every row — filter
  them the same way before their next run.
- **`recheck_out_of_scope_categories.py`** re-runs only the department step
  (`categorize.classify_departments()`) on rows the OLD flat classify put in
  an out-of-scope department — a sample found real food misfiled there
  (Jacobs coffee, wine, vodka, beer, water, yogurt under "Ладник за
  шише"/bottle cooler, pulled in by packaging words STAKLO/ШИШЕ/ЧАША).
  Still non-food -> category set to the department; in scope -> set to NULL
  for `backfill_silver_categories.py`; no confident answer -> untouched.
  Resumable with no progress file (a not-yet-rechecked row still points at
  a subcategory inside an out-of-scope department). 22,671 rows / 227
  requests when first launched; stops a pass after 5 consecutive failed
  chunks (a throttled provider otherwise burns ~30s of retries per chunk).

At the time, 23,622 silver rows (29%) were already classified into
out-of-scope departments.

## Two-stage category classify (main department -> subcategory), 2026-09-24

Follow-up to the `trim_existing()` section above: even with script
normalization, pure `fuzz.token_set_ratio` ranking of all ~1,614
subcategories still let incidental tokens win (a pepper spice ranked
"Стакло и тегли"/Glass & Jars first because of the word STAKLO; a sports
drink never had "Спортски пијалоци" in its top 15). `categorize.py`'s
`classify_products_two_stage()` now classifies into one of the ~25 main
categories first (`_MAIN_CLASSIFY_SYSTEM_PROMPT`, full list, no trimming),
then only ranks/shows that department's own subcategories — 19 of 27 main
categories have under 60 subs, so stage B is usually untrimmed.
**Both `backfill_silver_categories.py` and `build_silver_products.py` use
it** (the latter's inline per-chunk classify was the old flat pass until
the same day — a spot-check of its real output had trousers and a L'Oreal
shampoo in "Kids Sand Toy", Ballantine's in "semi-finished bread").

**Real bug caught in the first cut of that function, worth remembering**:
it validated LLM-returned ids against a set of psycopg `uuid.UUID` objects,
so `cat_id in valid_ids` was always False and every result silently came
back None — the exact UUID-vs-string trap the "Category hierarchy" section
of this file already documents. An end-to-end test returned all-null *with
no exception*, which was first misread as throttling. Fixed by comparing
`str()` forms; main ids from stage A are also validated before reaching
SQL, and a failing stage-B call for one department no longer discards the
rest of the batch.

**Verified live (Groq, 8 real previously-misclassified products)**: pepper
spice -> Spices/Црвен пипер (was "Bottle cooler"), sports drink ->
Beverages/Спортски пијалоци (was "non-food"), Johnnie Walker -> Alcoholic
drinks/Виски (was "Cups for water"), L'Oreal shampoo -> Personal
care/Шампон (was "Kids Sand Toy"). That same test had two stage-A
(department-level) misses — a t-shirt ("MAICA ... PEPERMINT") went to
Personal care, pulled by the word "peppermint"; Ballantine's whisky went to
"Пијалоци" (non-alcoholic Beverages) instead of Alcoholic drinks.

**Stage A fixed the same day**: `_MAIN_CLASSIFY_SYSTEM_PROMPT` now says to
judge by the product's type noun and ignore flavor/scent/color/variant
words, to read Latin-transliterated Macedonian as Macedonian (a short
glossary: MAICA = маица, ШALVARI, KILOTI, ...), and that anything
alcoholic goes to "Алкохолни пијалоци", never "Пијалоци"; stage A also
now shows "Macedonian / English" department labels (`categories.name_en`)
instead of the Macedonian name alone. Verified live on Gemini: 15/15
correct departments — both earlier misses plus ten products deliberately
NOT named in the prompt's glossary/examples (a shirt, a tracksuit, beer,
vodka, lavender shower gel, vanilla pudding, lemon dish detergent, mint
candies, orange juice, lemon-ginger tea), to check the rules generalize
rather than just patching the two failures. Not yet re-verified on Groq
(throttled at test time), which is where the original misses happened.
**Rows classified before this change are not retroactively fixed.**

**Packed stage B + short prompt ids, same day.** The first two-stage cut
made one stage-B request per department in the chunk — ~12-16 API calls
per 100-product chunk instead of 1 — and the first real backfill run
managed 106 rows in 15 minutes before free-tier request limits stopped
it. Stage B now packs departments into as few requests as fit
`STAGE_B_MAX_CHARS` (9000 — sized for Groq's ~8k tokens/minute cap and
Cloudflare's 32k context), each department as its own section; a product
may only take a subcategory from its own section, enforced when mapping
the answer back (a cross-section or made-up id is rejected — verified
with a deterministic fake-LLM test). All prompts now use short local ids
(`p0`, `d3`, `c12`) instead of 36-char UUIDs, the single biggest token
cost. Verified live on OpenRouter: 12 previously-misclassified products,
7 departments, **3 API calls, 12/12 correct** (t-shirt -> Маица, trousers
-> Женска облека, Ballantine's -> Виски, men's shirt -> Кошула, fabric
softener -> Омекнувач за ткаенини).

**`backfill_silver_categories.py` was classifying on `canonical_name`,
not `raw_string` — real bug, fixed 2026-09-24.** Found investigating
whether "no subcategory fits" results needed new categories: 2,710
null-category rows have a canonical_name collapsed to just "(unbranded)"
(+ size), so the model was asked to classify the literal word
"(unbranded)" — while their raw strings were perfectly classifiable
("ПРЕСА ЗА ЛУК", "КАРИ ЗАЧИН 50ГР", "СИЛИКОНСКА РАКАВИЦА ЗА ТОПЛО").
canonical_name also drops the product type for many branded rows
("Nena", "AGROKREM BLOK"). `build_silver_products.py` already classified
on raw_string; the backfill now matches it. Live check on 15 such rows:
previously unclassifiable, now e.g. artificial flowers -> Вештачко
цвеќе, oven mitt -> Ракавици за топло, kids' ski gloves -> Ракавици.
Before building any "create a subcategory when nothing fits" pass,
re-measure what is still null after this fix — the null pool was
inflated by this bug, and a shape check found only ~3.7% of it
code-like junk that should stay null.

**Fixing category misses, three layers (2026-09-25).** Per-model
spot-check accuracy that day: Gemini ~28/30, OpenRouter `glm-5.2` ~24/30,
Groq weaker, Cloudflare and dots-3 bad (see below). (1) Prompts:
`_MAIN_CLASSIFY_SYSTEM_PROMPT`/`_SECTIONED_CLASSIFY_SYSTEM_PROMPT` gained
"read the WHOLE name" examples for the single-word traps actually seen
("МОЛИВ ЗА УСНИ" lip pencil -> not stationery, "ТАКО ШКОЛКИ" taco shells ->
not seafood, "МОДАР ДОМАТ" = aubergine) and "Other is never a fallback for
food". (2) `recheck_out_of_scope_categories.py --department NAME` re-checks
rows already confirmed as an out-of-scope department — the harmful miss,
since those rows silently leave comparison; resumable via
`data/logs/recheck_department_progress.txt`. (3)
`second_opinion_categories.py`: re-classifies rows whose `updated_by_model`
is a weaker model with Gemini and queues DISAGREEMENTS to
`category_review_candidates` (the existing `/admin/category-review` UI) —
never overwrites; progress in `data/logs/second_opinion_progress.txt`.

**Don't use Cloudflare Workers AI (`@cf/qwen/qwen3-30b-a3b-fp8`) for
category classification — found 2026-09-25.** It had the cleanest brand
extraction of the four providers (0 grounding flags / 732 rows), but a
spot-check of 22 of its 1,319 two-stage classifications had ~10 wrong,
including food pushed into non-food departments where the scope rule
would silently exclude it (stuffed zucchini -> Office supplies, Trolli
candy -> Automotive, eggs -> "Household baskets"), versus 28/30 correct
for Gemini on the same kind of check. The actor-provenance columns made
the fix exact: the 1,233 rows it classified that hadn't since been
touched again were reset to NULL (`updated_by_provider = 'workers_ai'
and updated_at > '2026-09-25 09:25'`) for Gemini/OpenRouter to redo.
Switching to a bigger Workers AI model (gpt-oss-120b, llama-3.3-70b...)
was considered and rejected by the user: they drain the same 10k-neuron
daily allowance several times faster. **Its free allowance resets on a
rolling 24 hours from use, not at midnight UTC** — confirmed: capped at
04:06 UTC, back at 09:25 UTC, ~24h after the previous day's 09:00-09:38
UTC use.

**Groq's real limit, finally read from its own error body**: the free
tier gives `openai/gpt-oss-120b` **200,000 tokens per DAY** (rolling
window), per model. That — not per-minute throttling — is why every
Groq run all day died around chunk 17-20 while tiny health checks kept
passing. Other Groq models have their own separate daily buckets.

It also has an **8,000 tokens-per-MINUTE cap that applies to a single
request** (input + `max_tokens`): a bigger request fails with `413 Payload
Too Large` ("Request too large ... on tokens per minute (TPM): Limit 8000,
Requested 8612"), not a 429, and retrying never helps. Found 2026-09-26: a
fresh-quota backfill pass on the last ~240 null rows lost most of its
stage-B packs to 413s (`STAGE_B_MAX_CHARS=9000` plus `call_groq`'s
`_estimate_max_tokens` goes over 8k). **Fixed the same day**:
`llm_match._groq_max_tokens()` fits `max_tokens` under
`GROQ_REQUEST_TOKEN_LIMIT` (8000) minus the estimated input;
`call_groq.stage_b_max_chars = 4000` makes `categorize.py` pack stage B
smaller for Groq only (any caller can set that attribute); and
`backfill_silver_categories.py --chunk 40` shrinks stage A. Verified: no
413s afterwards.

Groq models tested that day on 40 null-category rows each (both ~70-75%
right, weaker than Gemini, so both are on `second_opinion_categories.py`'s
`DEFAULT_WEAK_MODELS`): `openai/gpt-oss-120b` 23 classified (creatine ->
"Other", an Essence concealer -> office supplies, anti-snoring nose strips
-> nose scissors); `qwen/qwen3.8-27b` (`LLM_MATCH_GROQ_MODEL`, own daily
token bucket) 19 classified (coffee filters -> tea filters, a makeup
highlighter -> hair spray). Groq's model list had no Llama chat model then,
only the `llama-prompt-guard` filters. **Don't use Groq for brand
extraction**: a 30-row test called "CELER" (celery) and "БАМБОО" (bamboo)
brands; OpenRouter's nemotron-3-ultra got 14/16 on branded rows and
correctly left produce unbranded.

## Cloudflare Workers AI — `max_tokens` had no idea about the model's own context window, 2026-09-24

Real bug found live running the category backfill's `workers_ai` shard:
100% of a real 81-chunk shard failed with `400 Bad Request`, not
throttling. Raw error body from Cloudflare was explicit once actually
read: `"This model's maximum context length is 32768 tokens. However,
you requested 32768 output tokens and your prompt contains 13986
characters (more than 0 characters, which is the upper bound for 0 input
tokens)."` — `@cf/qwen/qwen3-30b-a3b-fp8`'s 32,768-token limit is the
TOTAL context window (input+output combined), not an output-only cap.
`_estimate_max_tokens()` (this file's shared, provider-agnostic ceiling
function, see its own docstring above `call_gemini()`) was never told
about any per-model context-window limit and happily requested 32,768
OUTPUT tokens alone for a real 100-item classify prompt — leaving
literally zero budget for the actual input, guaranteeing a 400 on any
non-trivial request. A tiny isolated test call (short prompt, well under
whatever ceiling) passed cleanly, which is exactly why this wasn't
caught before a real sharded run — same "a small test can't prove
sustained/full-size behavior" lesson this file has hit repeatedly
elsewhere (the embedded-429 minimax-m3 incident, the CHUNK_SIZE
truncation bisection).

Fixed with a workers_ai-specific `_workers_ai_max_tokens()` (NOT a change
to the shared `_estimate_max_tokens()`, which other providers' own much
larger context windows don't need this correction for): estimates real
input tokens from `len(prompt)` at the same ~1.4 chars/token density this
file's Cyrillic-tokenization findings already established (rounded
generous, erring toward UNDER-estimating available headroom rather than
over), reserves a 1000-token safety margin, and caps the result — first
cut at `[1024, 8192]` (the same 8192 ceiling already proven safe
elsewhere in this file for models prone to truncating on a bigger ask).
Verified live: the exact same real 100-item classify prompt that 400'd
before now computes `max_tokens=8192` and returns a clean, fully-parsed
100-result response.

**That 8192 cap was itself wrong for this model, found the SAME day
running a real 81-chunk shard**: the 400 was gone, but most chunks now
failed a DIFFERENT way — truncating mid-JSON (`"Unterminated string
starting at..."`), because real observed `prompt_tokens` for this
workload run ~7,700-9,200, leaving ~22,000-24,000 tokens of genuine
headroom that the flat 8192 cap never used. Also found the SAME
diagnostic print meant to help debug this was itself misleading — its
`max_tokens=` label still called the shared `_estimate_max_tokens(prompt)`
(always 32768 for a prompt this size) instead of the value actually sent,
so it looked like the fix hadn't applied at all when it had; fixed to
print `_workers_ai_max_tokens(prompt, system_prompt)` instead. Raised the
cap to `[1024, 16384]` — roughly half the real observed headroom, not the
full amount, specifically BECAUSE `@cf/qwen/qwen3-30b-a3b-fp8` is a
confirmed reasoning model (see `call_workers_ai()`'s own comment — real
`reasoning`/`reasoning_content` fields burning completion tokens even on
trivial prompts), and this file's own `nemotron-3-ultra-550b-a55b:free`
incident (see the OpenRouter section above) already documents a bigger
ceiling turning a reasoning model's truncation into a genuine HANG past
its client timeout instead — a strictly worse failure mode. **Not fully
live-verified at 16384 specifically — the OpenRouter/Workers AI account
was mid-throttle (429) at the moment this was tested**, so watch the next
real run for either continued truncation (raise further) or a request
stalling near `call_workers_ai()`'s 90s timeout (drop back down,
same "don't re-raise without confirming live" discipline the
`_estimate_max_tokens()` floor's own docstring already established).

## Actor provenance: who and which provider, 2026-09-24

**`source_provider` (below) was renamed `created_by_provider`** and joined
by `created_by`, `updated_by`, `updated_by_provider`, `updated_at` on the
silver tables — see `services/api/CLAUDE.md`'s "Actor provenance" note for
the design (seeded system users with fixed ids, a `stamp_row_actor()`
trigger). What it means for scripts here: **`db.connect(provider)` stamps
the connection** with the actor (`SMETKA_ACTOR`, default `claude-code`;
the API's scheduler sets `ingest-scheduler`) and the LLM provider, and the
trigger attributes every insert/update on those tables from that — no
script sets the columns by hand. The concrete model is recorded too
(`*_by_model`, from `llm_match.PROVIDER_MODELS`, which reflects env
overrides such as `LLM_MATCH_OPENROUTER_MODEL`) — so a test run of an
alternative model is distinguishable from the default in the data. LLM scripts pass their `--provider`
(`build_silver_products.py`, `backfill_silver_categories.py`,
`backfill_silver_brands.py`, `recheck_out_of_scope_categories.py`); other
writers get the actor with a NULL provider. `promote_silver_staging.py`
copies the staging row's own `created_by`/`created_by_provider` into the
real table. Gold products and brands get the same columns next.

## `silver_products.source_provider` — per-row LLM provenance, added 2026-09-22 (renamed `created_by_provider` 2026-09-24)

Spot-checking a 60-row random sample of the ramstore+spar
`build_silver_products.py` backlog (run live, not a `--dry-run`) surfaced
several real quality issues — generic descriptive words extracted as
`brand` instead of null (e.g. "BRIШAЧ POMEKS" → brand "BRIШAЧ", literally
"wiper", instead of the real brand "Pomeks" sitting right in the text),
~45-50% of sampled rows with `category_id` still null, a few outright
wrong categories (a pencil classified as canned peas; fusilli pasta as
"Eyebrow Lift Gel"), canonical names that drop the actual product identity
(a whipped-cream spray's canonical name became just "DESPAR Лименка" —
"Despar can"), and one real unit-parsing bug (150L trash bags converted to
150,000ml with a nonsensical "Пластично шише"/plastic-bottle suffix). None
of this was pinned to one provider before now — this session ran the
ramstore+spar backlog across Gemini/Groq/OpenRouter/Workers AI
interchangeably (see the shard-orchestration notes throughout this
session), so there was no way to tell whether a bad row came from a
prompt-level bug (shared across every provider) or a specific provider's
own weaker instruction-following.

Added `silver_products.source_provider` (nullable `varchar(20)`,
migration `0034_source_provider.sql` — hand-written directly against the
live DB, `drizzle-kit generate`/`push` still hit the same TTY-prompt
blocker this file's "Migration tooling note" already documents in
`services/api/CLAUDE.md`) — stores whichever `--provider` value
(`gemini`/`groq`/`openrouter`/`grok`/`mistral`/`workers_ai`) actually
produced that row's extract/classify/brand-resolve calls.
`insert_silver_product()` now takes it as a parameter, threaded straight
from `run()`'s own `provider` argument at its one call site. **Only set
going forward from 2026-09-22** — every row imported before this column
existed (all of Vero+KAM, and most of the ramstore+spar backlog already
landed by the time this was added) has `source_provider = NULL`, with no
way to recover which provider actually produced it retroactively. The
`on conflict (chain_id, raw_string) do update set raw_string =
excluded.raw_string` upsert deliberately does NOT also update
`source_provider` on a conflict — same "first writer wins" attribution
every other column on this row already gets (brand/category/canonical
name aren't overwritten by a second concurrent insert either), so a row's
`source_provider` always reflects whichever provider's process actually
won the race to create it, not whichever last touched it.

**Intended use**: once the ramstore+spar backlog finishes, group the
quality-audit findings above by `source_provider` — if the bad rows
cluster on one provider, the fix is a provider choice (or a
provider-specific prompt adjustment); if they're evenly spread, it's a
shared-prompt bug in `build_silver_products.py`'s extract/classify system
prompts themselves and needs fixing there instead.

## Full-corpus quality audit + the `brand_aliases` cache-poisoning gotcha — 2026-09-23

Direct follow-up once the ramstore+spar backlog above hit 100%
(41,725/41,725). `audit_silver_products.py` (new — `grounding`/
`categories`/`summary` subcommands) is the detector-only script the
`source_provider` section above was built for. Real calibration finding,
worth remembering before writing any similar check: comparing just the
resolved `brand` name against `raw_string` (via `rapidfuzz.fuzz
.partial_ratio` on Cyrillic-transliterated, lowercased, alnum-only forms
— reuses `brand_logos.py`'s existing `cyrillic_to_latin()`, not a new
transliteration table) was **useless** — confirmed real cross-row content
swaps scored 57-66 (looks "grounded") while confirmed legitimate brand
resolutions (Zott for a "Monte" dessert, "Lighthouse" for the phonetic
Cyrillic "Лајтхаус") scored 50-54 (looks "ungrounded") — short brand
strings produce coincidental character alignment regardless of real
semantic relationship. Comparing the FULL `canonical_name` against
`raw_string` instead gave real separation (confirmed bugs 38-48,
confirmed legitimate matches 72-90) — `GROUNDING_THRESHOLD = 55` sits in
that gap. Excludes `canonical_name ilike '(unbranded)%'` — those
trivially never match raw_string and aren't a bug, just a correctly-empty
field.

**Full-corpus run: 1,204 / 77,320 rows flagged (1.6%)**, roughly
proportional across `source_provider` (no outlier provider). Real
confirmed severe cross-row content swaps found (canonical_name/brand
entirely from a DIFFERENT, unrelated product — worse than the
already-known identity-loss pattern): Nutella biscuits → "Moët &
Chandon" champagne (×3), an Opal baking-dish set → "Сазио" wax crayons
while the real Сазио markers row in the same batch → "Сајкебон" beef
noodles, balsamic vinegar → an apple/cholesterol supplement, a
nacho-cheese snack → "Podravka KREKER MEDITERAN", an air freshener →
a New Year's helicopter toy, a pot set → "Tomezza" ketchup+mayo, every
sampled Amadori chicken product → brand "Davena" (systematic, not a
one-off). All 1,204 flagged rows deleted via `audit_silver_products.py
grounding --apply` (real FK handling required — confirmed live via
`pg_constraint` that both `price_observations.silver_product_id` and
`silver_products_gold_product.silver_product_id` are `NO ACTION` not
`CASCADE`, so those references are cleared/removed before the
`silver_products` delete, never the other way around).

**The real, generalizable root cause, found reprocessing those 1,204
rows**: the identical "Nutela → Moët & Chandon" wrong mapping recurred
verbatim across both Gemini and Groq — too consistent to be per-run model
confusion. Traced to `brand_aliases`: a stale row (`raw_text = "Nutela"`
→ Moët & Chandon's `brand_id`) left over from the original bad
extraction run. `known_brand_id()` checks this cache BEFORE ever calling
an LLM, so any future row whose extracted `brand_raw` matches exactly
gets the same wrong brand forever, regardless of provider — **deleting
the bad `silver_products` rows alone never touches this cache**, so the
bug recurs on every reprocessing attempt until the alias itself is fixed.

**This generalizes past Nutela.** Several already-documented historical
brand-conflation fixes elsewhere in this file (Fino/Pedigree in
`match_fino_images.py`'s section, the Nena/Маја and Amadori/Davena-class
findings in `audit_brands.py`'s section, a Stolichnaya/Diplomático mixup)
corrected the affected PRODUCT rows at the time but never cleaned the
underlying `brand_aliases` CACHE entry — so the exact same wrong
resolution is still sitting there, ready to poison any new raw string
with matching brand text, indefinitely. Ran the identical grounding check
against `brand_aliases.raw_text` vs. its resolved brand's
`canonical_name` (same check, different table): **99 / 9,412 rows
flagged.** Built `fix_brand_alias_cache.py` (a one-off remediation
script, not a recurring audit subcommand — this class of fix shouldn't
recur once the underlying scripts stop leaving stale aliases behind) —
deletes every flagged alias except a small hand-verified whitelist
(same-brand-different-script matches: Хајнц/Heinz, Ајфон/iPhone,
Неквик/Nesquik, Бејлис/Baileys, etc.; the Disney-franchise-character
pattern — Mickey Mouse/Lilo & Stitch/Frozen/Winnie the Pooh all correctly
resolve to brand "Дизни", flagged only because a character name shares
no text with the studio name; Zott/Monte; Ferrero Rocher/Рафаело; the
documented intentional Eco York→Dove fix). **Deliberately delete-by-
default rather than flag-only**, unlike this file's other audit
scripts — the risk here is asymmetric: a wrongly-deleted good alias costs
one extra LLM brand-resolve call next time it's seen; a wrongly-KEPT bad
one silently corrupts data forever. **58 aliases deleted.**

**Practical implication for any future brand-conflation fix in this
codebase**: fixing the affected product rows is not sufficient on its
own — the `brand_aliases` cache entry that caused the bad resolution has
to be found and removed too, or the identical mistake resurfaces the
next time a chain publishes a raw string with matching brand text. Add
this as an explicit step to any future brand-fix pass rather than
re-discovering the gap again.

## `silver_products_staging` — verify-before-promote workflow for new chains, added 2026-09-23

Direct process fix for the exact incident the grounding-audit section
above describes, at the user's own explicit request: "when we import new
chain import in silver temp table when we are sure data is good then
migrate it to the real silver table." Before this, `build_silver_products.py`
wrote straight into the real `silver_products` table (and the real, shared
`brand_aliases` cache) on every run — which is how the 1,204-row cross-row-
content-swap bug and the `brand_aliases` cache-poisoning bug both reached
production data undetected in the first place. Staging closes that gap for
any FUTURE chain import; it doesn't retroactively change how Vero/KAM/
ramstore/spar were already imported.

**Two new tables, exact schema mirrors of `silver_products`/`brand_aliases`**
(`services/api/src/modules/database/schema.ts`'s `silverProductsStaging`/
`brandAliasesStaging`, migration `services/api/drizzle/0035_silver_staging.sql`,
hand-written directly against the live DB — a pure two-CREATE-TABLE diff,
so it didn't hit the drop+add TTY-prompt issue documented elsewhere in this
file for `drizzle-kit push`/`generate`). Deliberately separate tables, not
an `isStaging` boolean column on the real ones — a bad staging run can be
wholesale truncated with zero risk of an unindexed filter leaking a
staging row into a real query, and staging rows never touch
`price_observations`/`silver_products_gold_product` FKs at all until
promotion.

**`build_silver_products.py --staging`**: every write point
(`insert_silver_product`/`known_brand_id`/`write_brand_alias`/
`already_done_pairs`/`target_rows`) takes a `staging: bool` parameter and
redirects to the staging tables when set. Two things are DIFFERENT from a
non-staging run, not just table-swapped:
- `backfill_price_observations()` is skipped entirely in staging mode —
  linking `price_observations.silver_product_id` to an unverified staging
  row would make it visible through the real join before the grounding
  audit ever looks at it. That linkage happens only at promotion.
- `known_brand_id()` in staging mode checks the real `brand_aliases` first
  (safe — already verified by a prior promotion), then falls back to
  `brand_aliases_staging` (this run's own not-yet-verified resolutions) so
  a repeated brand string within one staging run doesn't re-ask the LLM.
  `write_brand_alias()` writes ONLY to `brand_aliases_staging` in staging
  mode — never the real cache. **`resolve_brand_id()`'s new-brand-row
  creation is the one exception, deliberately NOT staged**: a brand row
  with zero products pointing at it is inert, trivially-cleanable clutter
  (same shape as the orphaned-gold-products cleanup elsewhere in this
  file) if it turns out to be wrong, unlike a bad alias in the shared
  cache, which actively poisons every future lookup of that raw text —
  that asymmetry is why only the alias write needed staging, not the
  brand row itself.

**`promote_silver_staging.py`**: reuses `audit_silver_products.py`'s own
`is_grounded()` (same `GROUNDING_THRESHOLD=55`, canonical_name-vs-
raw_string comparison — not brand-vs-raw_string, that file's own
calibration notes already found that useless) rather than a second,
drifting copy of the same check. For every staged row: grounded rows are
upserted into the real `silver_products` (via `build_silver_products.py`'s
own `insert_silver_product()`, imported directly — same upsert, same
function, not reimplemented), their `price_observations` backfilled, and
their `brand_aliases_staging` entry copied into the real `brand_aliases`
**only if that raw_text isn't already cached there**. Ungrounded rows are
just never copied anywhere — this is the entire point: no separate
"hunt down the poisoned alias" step is needed the way
`fix_brand_alias_cache.py` needed one for the real table's own historical
mistakes, because the bad resolution never reached the shared cache in
the first place. Every reviewed staging row (both promoted and dropped)
is deleted from `silver_products_staging` afterward, except one whose
promotion itself hit a real DB error (left in place so a re-run retries
it, not lost) — a dropped (ungrounded) row is NOT retried in place; a
later `build_silver_products.py --staging` run regenerates it fresh from
`price_observations` if it's still there. Also prunes
`brand_aliases_staging` rows no longer referenced by any remaining
staging row.

Run:
```
uv run build_silver_products.py --chains newchain --staging
uv run promote_silver_staging.py --chains newchain             # report only
uv run promote_silver_staging.py --chains newchain --apply     # promote good, drop bad
```

**Verified live 2026-09-23** with a real single-row round trip (not just
type/logic-checked): staged a real Vero raw string
("ПИВО СКОПСКО ЛИМЕНКА 8Х0.33Л 7+1 ГРАТИС") via `--staging`, confirmed it
landed only in `silver_products_staging` (brand correctly resolved from
the existing real `brand_aliases` cache, `price_observations` correctly
NOT yet linked), then ran `promote_silver_staging.py --apply`: the row
passed the grounding check, was upserted into the real `silver_products`,
17 real `price_observations` rows got linked, and `silver_products_staging`
was empty again afterward.

**Not retroactively applied to any chain already imported directly**
(Vero, KAM, ramstore, spar) — this is a process fix for future imports,
not a redo of past ones; those four chains' existing data was already
covered by the separate grounding-audit remediation above.

## `backfill_silver_categories.py` / `backfill_silver_brands.py` — filling the real gaps `products`/`productAliases`' retirement left, 2026-09-23/24

Two real, NOT-silently-dropped gaps flagged (but not fixed) by the
"`products`/`productAliases` retired" section below: no
`silver_products`-targeted equivalent of the old direct-by-name
classification pass existed, and (found later, spot-checking category
quality) `brandId` coverage had a real gap too — 30,607 / 82,408 rows
(37.1%) had no `brandId`. Both scripts follow the same shape: reuse the
existing extract/classify/resolve machinery
(`categorize.py`'s classify helpers; `build_silver_products.py`'s own
`known_brand_id()`/`resolve_brand_id()`/`write_brand_alias()`/
`build_brand_prompt()`/`parse_brand_response()`; `build_catalog.py`'s
extraction prompt) rather than writing new prompts, and re-query their
NULL target column fresh every run so a killed/throttled run just picks
back up — no separate progress-tracking file needed.

**`backfill_silver_brands.py` has two cohorts of very different cost**,
split by whether `brandRaw` is already set: **1,610 rows had `brandRaw`
but no `brandId`** (the original per-chunk brand-resolve call failed for
that chunk at import time) — cheap, `known_brand_id()` is a pure cache
lookup first, only genuinely new brand text needs an LLM call. **28,997
rows had NEITHER** (extraction itself never produced a brand) — needs a
fresh extract call per row, same cost order as the original chain
import; deliberately NOT the default, opt-in via `--include-unextracted`.
First real run 2026-09-26, scoped with `--chains ramstore,spar` (2,963
in-scope rows; a sample showed ~half genuinely have a missed brand —
Podravka, Coca-Cola, Pastela — and ~half are truly unbranded: a broom, a
rolling pin). Rows an extract call answers with no brand are recorded in
`data/logs/brand_extract_no_brand.txt` and skipped on later runs (delete
the file to re-extract); 5 consecutive failed extract chunks stop the pass.

**Real bug found live running the cheap cohort**: aggregating every
unresolved brand string across the WHOLE target pool up front (unlike
`build_silver_products.py`'s own brand-resolve, which only ever sees the
handful of unique strings surfacing from one 15-row extraction chunk)
hit a real `413 Payload Too Large` on Groq. Lowering this script's own
batch size (150 → 60 → 20) made zero difference — the actual bulk turns
out to be `trim_existing()`'s own `MAX_EXISTING_SHOWN=60` existing-brand
list, which stays constant regardless of how small the NEW-string batch
is. **Not yet fixed at the root** — 1,212 of 1,610 resolved before
hitting this wall consistently on the remaining 398; a real fix would
need a smaller existing-brand cap for this specific call site (or a
provider with a bigger payload limit), not more batch-size tuning.

**Category backfill, real numbers across several bounded passes
2026-09-23**: 26,968 → 25,380 NULL rows (~1,588 classified) before
consistently hitting each provider's own soft-throttle wall (Groq: fails
every chunk after ~17-20 in a row, even right after an isolated test
call succeeds cleanly — the real constraint is sustained-request-rate,
not a single-call health check; Gemini: same shape, further out, ~46
chunks before throttling). **Spot-check of 40 random newly-classified
rows found the classifications themselves are genuinely good** (ajvar →
Ajvar, Domestos → Toilet Cleaners, gummy candy → Gummy Candies, etc.) —
no repeat of the severe cross-row content-swap bug — but surfaced one
real, recurring pattern worth a closer look before trusting Clothing
categories broadly: **T-shirts/tank tops ("МАЈЦА") and panties
("КИЛОТИ") repeatedly land in Underwear/Pajamas subcategories** instead
of general clothing — happened 3 times in one 40-row sample, looks
systematic rather than a one-off.

**`OPENROUTER_MODEL`'s default was silently dead for an unknown stretch
of this session — found live 2026-09-23 debugging the category
backfill's 95% chunk-failure rate.** `llm_match.py`'s
`OPENROUTER_MODEL` default (`inclusionai/ling-3.0-flash-vl:free`, the
model verified and set as default back when this section first covered
OpenRouter — see that entry above) had been discontinued from
OpenRouter's free tier entirely; every call 404'd with an explicit body
message pointing at the paid replacement slug. Free-tier model
availability on OpenRouter isn't a stable, set-once decision — this is
the second time this file has had to replace a "verified working"
default after it silently died (the first was the embedded-429/`401`/
`402`/`502` transience already documented, but this is a different,
permanent failure class: the model itself stopped existing on the free
tier). **Also found live the same session: OpenRouter's own
`free_model_daily_requests` field (`GET /api/v1/key`) is a real,
enforced account-wide daily cap that WAS hit** (803/1000 used from a
single day's heavy testing) — this directly contradicts this file's own
earlier finding (2026-09-02, in the OpenRouter section above) that the
documented 1,000/day cap "does NOT match observed real-world
enforcement." Either OpenRouter's enforcement changed since that
finding, or the earlier finding was measuring something else — don't
fully trust either claim without re-checking `GET /api/v1/key` live,
since this file now has two contradictory data points on the same
question. Reset to `0/1000` the next calendar day (confirmed live
2026-09-24), consistent with it genuinely being a daily cap.

Replacement, found by testing ~10 currently-listed free models live:
several 429'd immediately (contended shared upstream, matching the
`limit_source: "upstream_provider_shared_pool"` pattern already
documented for Gemma above); `nex-agi/nex-n2.5-mini:free` had a real,
structural problem, not transient noise — it went into runaway
reasoning and returned truncated output with literally no content at
all (`finish_reason="length"` at 17,949 completion tokens for a 15-item
classify request); `z-ai/glm-5.2:free` (one of the SAME two models this
file's own 2026-08-31 entry already found 429ing on the shared Google
pool) responded correctly on one isolated test call, so it was set as
the default.

**That did NOT hold up — found immediately running a real 3-way
sharded backfill the same day.** glm-5.2's OpenRouter shard failed
EVERY chunk from the first one — 3 direct, repeated retries against a
real classify-shaped payload all came back the identical `429
Too Many Requests`, `"z-ai/glm-5.2:free is temporarily rate-limited
upstream"`, `provider_name: "Decart"`,
`limit_source: "upstream_provider_shared_pool"`. The one earlier
isolated success was luck (a brief gap in an otherwise persistently
overloaded shared pool), not a real signal the model had become
reliable — the same contention this file's own 2026-08-31 entry already
found on this exact model, just not verified again before being trusted
as a default. **No currently-tested free OpenRouter model has proven
reliable under sustained load as of 2026-09-24.** Kept as the default
anyway (strictly better than the previous permanently-404ing one, and it
does sometimes work), but don't trust an OpenRouter shard's quiet
completion as evidence of real progress — check DB row counts directly,
same as every other provider. **Lesson, worth remembering for the next
model swap**: one successful isolated call is NOT enough verification
for a free-tier model on this platform — this file's own
`llm_match.py`/`build_silver_products.py` sections already document
needing a REAL sustained-load run to surface throttling that a single
call hides (the embedded-429 minimax-m3 incident, the CHUNK_SIZE
truncation bisection) — this OpenRouter-model pick skipped that step
and paid for it within the same session.

**Update 2026-09-25: the free glm-5.2 variant is gone.** It did recover
and classified ~1,400 silver categories on 2026-09-25 (~35/40 correct on
spot-checks), then that evening every call started returning `404` "This
model is unavailable for free. The paid version is available now - use
this slug instead: z-ai/glm-5.2". The default was left pointing at the
dead slug on purpose (user decision: finish the category backfill on
Gemini instead of switching models), so **the `openrouter` provider fails
instantly until a replacement is chosen**. Candidates on the free list
then were `qwen/qwen3.8-27b:free` and `google/gemma-4-31b-it:free`; neither
has been spot-checked, and per the lesson above one good call isn't enough.
Also: `backfill_silver_categories.py` prints "0 classified, 0 still null"
when every chunk fails but fewer than 5 fail — the failures only show in
the unfiltered output, so a wrapper that greps just the summary lines
hides a dead provider.

## `brand_cleanup/` — reviewed brand clean-up, 2026-09-27

Ramstore/Spar brand work surfaced a dirty brand table (junk "brands" such as
"MAICA", "JORGAN", SKU codes; the same brand in several spellings, mostly
Cyrillic vs Latin). The matcher reuses whatever is in the table, so junk and
duplicates kept spreading. `apply_brand_cleanup.py <plan.json>` applies a
reviewed plan in one transaction (dry run by default; `--skip`/`--also` take
the review page's unticked/ticked ids): merges (products, gold products,
aliases move to the kept brand, web fields copied if missing, rename that
collides with an existing brand merges into it), part-of moves (abbreviations
like "СЛ" -> Swisslion, "Мач 3" -> Gillette), renames, and not-brand removals
(products un-branded with `brand_raw` cleared so re-extraction reads the full
name; `--unbranded-out` writes their ids for `backfill_silver_brands.py
--ids-file`).

Plans applied 2026-09-27 (7,299 -> 5,753 brands): `plan_2026_09_27.json`
(762 not-brands, 624 merges, 61 part-of, Bic rename), `..._followup.json`
(41 duplicates of brands the re-check rescued), `..._new_brands.json` (the day's
new brands: 47 junk, 17 merges, ZLN/ZILAN/codes -> Zilan). The un-branded food
products were re-extracted: 634 went to existing brands, 55 to 36 new ones —
about half of the NEW brands were junk again, so new brands from a run need a
look before they're trusted.

**Lessons, all from this run:**
- Judge "is this a brand" from its products, never the name alone. The
  name-only validity check flagged DET, Faner, Duks, Taze as junk; the
  duplicate check's `not_brands` flagged Kotanyi and Franck (it likely mixed
  up entries across clusters in a batch). A product-aware re-check put 380
  back, and a hand read found 14 more.
- Transliterate before fuzzy-matching names (`categorize._script_normalize`
  plus c->k, w->v, x->ks): the plain duplicate check never compared
  "Кока Кола" with "Coca-Cola".
- Brands with a website/logo are never removed automatically (user rule).
- When a flagged brand is rescued, re-run the duplicate grouping for it —
  "Котани" (113 products) stayed separate from "Kotanyi" because it was
  flagged when the merge groups were built.
- A bare generic word as an alias ("Ексклузив" -> Чоко Ексклузив) turns every
  "exclusive" product into that brand; delete such aliases.
- `data/flagged_invalid_brand_ids.txt` (skip list for the web search) is
  appended by the validity check — fix it when a flag turns out wrong (264
  real brands were taken back out).

**Manual follow-up, 2026-09-28** (logs in `data/logs/brand_*_2026_09_28*`):
every brand now has `canonical_name` in Macedonian Cyrillic and
`canonical_name_en` in the official English/Latin spelling, title case with
abbreviations kept upper (PIK, B.U.); every old spelling went into
`brand_aliases`. Keep that shape for new brands. Since 2026-09-29 the
brand-resolve prompt (`build_silver_products.py`, shared by
`backfill_silver_brands.py`) asks for both `canonical_name` (Cyrillic) and
`canonical_name_en` (official Latin). `resolve_brand_id()` matches on
either, creates new brands with both, and fills a missing English name on
an existing brand. SPAR North Macedonia's own
brands (Viva Fresh group, ex-Kit-Go — Economic, Italiano, Deluxe, Soft, Club,
Buna, Det, Fruita, Giga, Melons, Sweet Wafer) are marked via
`private_label_chain_id` from the group's own list
(vivafresh-rks.com/en/private-labels/).

`brand_rules.py` — product-level overrides applied right after the
`brand_aliases` lookup in `build_silver_products.py` and
`backfill_silver_brands.py`, for raw brand strings that belong to two brands
depending on the product (an alias can only point at one): "МАКС" on dry
goods -> Max (food), not MAX appliances/bicycles. (A Papadopoulou/Papadopoulos
rusk rule was added and removed the same day — "Papadopoulou" is just the
Greek genitive; biscuits and rusks are one company.) Rules name brands by
`canonical_name_en` and only fire when the alias already resolved to the
`from` brand. Add a rule there instead of re-pointing a shared alias.

The rules only run when a row gets its brand, so **after adding a rule, run
`reapply_brand_rules.py`**. It's a dry run by default and `--apply` commits.
It passes every row of each rule's `from` brand through the rules again,
moves the rows that change, lets gold follow when all members agree, and
rebuilds the moved rows' names. Read the dry run before applying: its first
run caught a Twins garlic bread ("…ЛЕПЧЕ … КАШКАВАЛ") that the cheese rule
would have moved to Twins (cheese), and the rule was tightened. Match whole
word starts (`(?<!\w)…`) so a short pattern like "пита" doesn't fire inside
"КАПИТАЛ".

**brand_status is kept in sync (2026-09-28):** `matched` whenever brand_id is
set; `unbranded` = confirmed no brand in the raw text (the model answered and
found none, or a reviewed junk/book row) — `backfill_silver_brands.py` never
re-asks those; `undetermined` = not resolved yet (failed call, or a junk brand
removed while the row may still carry a real one). Both Gemini scripts write it.

**Blocked names for new brands:** `data/blocked_brand_names.txt` (+
`brand_rules.is_blocked_brand_name`). The first Gemini re-brand run
(2026-09-28, 6,397 rows) minted 115 brands of which 98 were junk (Ouzo,
Premium, "М", Vkusno, Toscana…), many just removed by hand the same day. A
model-proposed NEW brand whose name is on that list (script/case-insensitive)
or is 1 character is now treated as "not a brand". `resolve_brand_id` also
matches `canonical_name_en` and aliases, since `canonical_name` is Cyrillic and
a Latin model answer used to mint a duplicate. Append to the list whenever a
review removes a junk brand.

**Gemini re-brand results (2026-09-28/29, `backfill_silver_brands.py
--include-unextracted`, in-scope `undetermined` rows only):** run 1
(`gemini-3.5-flash-lite`, 6,397 rows) branded 853, marked ~5,300 `unbranded`,
then hit free-tier 429s (26 of 407 batches failed). Re-runs on
`gemini-3.5-flash-lite` throttled again; `gemini-2.5-flash` 404s for this key,
`gemini-3.5-flash`/`3.6-flash`/`flash-latest` returned 503, `gemma-4-31b-it`
500, `gemini-3-flash-preview` malformed JSON — **`gemini-3.1-flash-lite` worked**
(`LLM_MATCH_GEMINI_MODEL=gemini-3.1-flash-lite`); list models with
`GET /v1beta/models` before guessing. It processed the remaining 349 rows
(18 branded, ~330 `unbranded`, 16 rows left in one failed batch).

Hand review of all 331 rows it marked `unbranded`: ~97% correct (bin bags,
bath mats, acrylic organisers, lighters, loose spices, unnamed cakes, bulk
cheese). The 10 misses were all brands that read like ordinary words — Spar's
own "ITALIANO" (5 sauce/spice rows), "FREŠ EKSPRES" wipes (Fresh), "ЧИЛИ ФРЕШ"
(Chilly), "РОЛЕТИ" kitchen towels (Roleti). Expect the same blind spot on
private labels; spot-check `unbranded` rows at a chain with own brands.
The review also surfaced misfiled categories, fixed by hand: the "Апостолки"
subcategory (47 sandals) sat under Слатки и десерти — re-parented to Облека и
обувки; electric coffee pots were under sun protection, a sous-vide pork
knuckle under salami, etc.

**Rusk category (2026-09-29):** new subcategory Двопек / Rusks under Леб и
пекарски производи; 68 rusk rows moved there with `move_products.py`
(toasters, Bake Rolls and Krambals stay where they were).

**Website link audit (2026-09-29, log `data/logs/brand_url_fixes_2026_09_29.md`):**
every `brands.website_url` was fetched. **Gotcha: this machine's network
drops under a burst.** 40 parallel requests turned ~840 live sites into
connection errors. Re-check at 2–5 parallel requests, and treat
`000`/ConnectError as inconclusive, not dead (absolutvodka.com, aviko.com
"failed"). Only real 404/410/402 answers got fixed (~40: moved sub-pages
→ root domain or the brand's current page, plus a few wrong targets such as
Merix → pazarluk.mk). Links kept on purpose:
- KAM's `manufacturer-products` page for KAM private labels (it is their
  only official page).
- Facebook/Instagram pages for small MK makers with no website (Perex,
  Aleksandros, FI-SA, Furna Dime…).
- Registry pages (GS1, CompanyWall) where web search found no website
  (Aster, Novito).

**Mixed-up brands split (2026-09-29).** Four brands held two or more makers
because one alias pointed at the wrong brand:
- Гранде → wine (KAM) + Гранде (тестенини).
- Рио → KAM drinks + Рио Кафе (Rio Caffe, coffee) + Рио Маре (tuna).
- Солеа → Солеа (Serbian cosmetics) + Солета (MK meats; the СОЛЕТА aliases
  had pointed at Солеа).
- Твинс → Velmar Foods' pizza/пирошки + Твинс (сирење) (plain cheese; Velmar's
  catalogue has none).
- Фит → cereals (Фит) + Penti's FIT tights (to Пенти) + Фит (цигари).

Об and О.Б. were both o.b. tampons; they were merged into О.Б. (site
ob-tampons.com). Its "Про комфорт"/"Pro Comfort" aliases were removed:
they're ordinary words, and they had branded a steering-wheel cover o.b.

`brand_rules.py` keeps these apart on future builds. The same pass found
Lavazza capsules under Рио Кафе (raw "КАФЕ ЛАВАЗА…", alias ЛАВАЗА added), and
generic-word aliases on Солета ("GRADI", "КИЧЕВСКИ"), now removed. A
disambiguating suffix like "(тестенини)" stays out of product names; see below.

## `rebuild_silver_names.py` — no more "(unbranded)" names, 2026-09-29

`build_catalog.build_canonical_name` used to fall back to the literal
"(unbranded)" + size when the model gave no variant. That produced 5,284
silver names like "(unbranded) 270g" for "СОЛЕТА СВИНСКА КОБАСИЦА СРПСКА ТЕНКА
270Г". It now takes `raw_string`/`brand_words` and builds the descriptive
part with `name_from_raw()`, which:
- drops size, pack and article-code tokens (DU-307, АЏ806190);
- drops brand words;
- converts Spar's legacy Latin keyboard encoding back to Cyrillic
  (SIREWE → сирење, SPANA] → спанаќ, SKARAXISKA → скараџиска);
- writes the result in sentence case.

When a row has a brand, only the resolved brand's own words are dropped
from the name. The extracted `brand_raw` is often a product line that
belongs in the name ("ЕВРОКРЕМ" under Swisslion, "PRALINE" under Evropa).

`rebuild_silver_names.py` applies the same logic to existing rows. With no
arguments it renames rows still carrying "(unbranded)". With `--brand NAME`
it renames every row of a brand. Run it after moving rows between brands by
hand: a silver name keeps the brand it was built with, so moved rows still
read "Solea …" until rebuilt. `--stale` finds, across the whole corpus, every row whose name
doesn't start with its current brand; 3,336 rows were renamed on
2026-09-29. It makes no model calls and doesn't touch gold names. Each run
logs to `data/logs/silver_names_rebuilt_*.json`.

**Prefer `--stale` over `--brand` (2026-09-30).** `--brand` renames every
row of a brand, not just the moved ones, and a rebuilt name loses earlier
fixes. It re-derives Spar words from the raw string, so words that
`cyrillize_spar_names.py` had converted come back Latin ("вакум" → VAKUM).
It also drops words the model had kept ("Ритуал"). After a `--brand` run
on a brand with Spar rows, run `cyrillize_spar_names.py --apply`. On
2026-09-30, 1,483 renames needed 229 Cyrillic words restored from the
pre-rebuild names; the log is
`data/logs/silver_names_cyrillic_restored_20260930.json`. The same day's
fix: sizes are formatted with `:g`, because a Postgres `Decimal` printed
"41.5g" as "41.500g" (33 names fixed).

**Brand-vs-raw audit (2026-09-29).** 1,055 branded rows had raw text that
never mentions their brand. Most were fine: a maker over its product lines
(Сириус/Деспина → Vitaminka, Еурокрем → Swisslion, Дивали → Luminarc), or
short brands (Фа, К2, ОБ) that a substring check can't see. The real errors
were:
- whole groups under the wrong brand: 36 Pedigree rows under Фино, Amadori
  under Давена, Пардон under Président, Libresse pads under Swisslion;
- about 30 single rows under an unrelated brand, e.g. a cushion under
  Peroni, cups under Philadelphia, Paulaner under Paşabahçe, Divella
  vinegar under Mirinda;
- supplier codes read as brands (HB, BH, К.Х, JB-5550, "ВП" = vacuum pack).

The code-like names are now in `blocked_brand_names.txt`.

The worst case was a brand called **"Флипс"** (flips), whose alias "ФЛИПС"
caught 88 rows from ~20 real brands (Stobi, Štark Smoki, Marbo Klipsi,
Agroplod, Bel France, Nongshim…). A generic product word used as an alias
catches every row that starts with it. 66 rows went back to their brands;
22 with no existing brand (Lay's, Pom-Bär, Viko, Colid…) are `undetermined`
for the next Gemini pass. The aliases were removed and the word blocked.

**Generic-word scan (2026-09-29).** Two checks catch this pattern:
1. Find aliases that aren't a spelling of their own brand but appear as a
   word in rows of 3+ other brands.
2. Find brands whose own name appears across many other brands.

Results:
- **92 generic aliases removed**, logged in
  `data/logs/brand_aliases_removed_generic_2026_09_29.tsv`. Examples:
  "БОБ" (beans) → SpongeBob, "DIWA" (melon) → Diva, "Мајчина" (thyme) →
  Kotányi, "ТИСЈУ" → Duni. Rows these aliases had already mis-assigned
  were fixed: 13 Magnum ice creams under Mars, gins under "Џин", Fa
  deodorants under Dettol.
- **23 junk brands deleted** (Love, Натурал, Океан, Бела, Пауер, Протект,
  Пјур…); their rows went back to `undetermined`.
- **Mixed brands with websites were split, not deleted:**
  - Голд → Gold coffee + Голд (живина) (frozen chicken).
  - Лукс → Unilever Lux shower gel + Лукси (paper goods).
  - Фреш lost its fish rows.

  `brand_rules.py` covers both splits.

**Stuck "no brand" rows (2026-09-29).** `backfill_silver_brands.py` skips every
id in `data/logs/brand_extract_no_brand.txt`. That log predates
`brand_status`, so 2,353 rows answered "no brand" by an older extraction sat
`undetermined` and were never re-asked or closed. `--recheck-no-brand`
re-asks them. On `gemini-3.1-flash-lite` the in-scope `undetermined` count
went 2,463 → 16: 214 rows got a brand and ~2,270 were marked `unbranded`.

About half of the **new** brands it created were still junk: codes (А-942),
flavours or types (Кимчи, Срирача, Шманд, Рустик), nouns (Ранец, Ролон, Плус),
or product lines of existing brands (Ишлери → Swisslion, Чоко Кексичи →
Štark, Леден Свет → Disney). Review new brands after every run; the
blocklist only stops names already seen.

**Empty gold products deleted (2026-09-29).** 553 `gold_products` had no
member rows. They came from a Sept 15–16 gold build that covered some
Ramstore and Spar rows; the audit reset then re-imported those silver rows
without a gold link. Gold currently covers only Vero and KAM (the 41.7k
Ramstore/Spar silver rows are gold-built later, by design). Nothing
referenced them except 20 pending merge suggestions. They're logged in
`data/logs/gold_orphans_deleted_2026_09_29.tsv`.

**Gotcha:** pending `gold_merge_candidates` have `keeper_gold_product_id =
NULL`, so any "member ≠ keeper" test is NULL-false for every pending row. A
clean-up using it deleted all 148 suggestions; they were restored from the
snapshot minus the 19 left with fewer than 2 products.

**`audit_category_words.py` — misfiled departments, no model calls.** It
learns which department each head word (first token, or second after a
brand, filler or adjective) almost always belongs to: ≥12 rows, ≥90% in one
department. Rows filed elsewhere are queued in `category_review_candidates`
with the word's commonest subcategory as the suggestion. The pet, baby and
automotive departments are skipped (they legitimately hold every product
type), and "Останато" is never suggested. A hand check of 60 found ~60%
clearly right, ~15% debatable and ~25% wrong: ambiguous words (ВОДА ЗА УСТА
→ water, ЕТИ ЏИН → gin) and legitimate special categories (gluten-free,
instant noodles). 650 rows were queued on 2026-09-29. Reviewed pairs are never
re-queued, so re-running after new ingests is safe.

**`cyrillize_spar_names.py` — Spar's Latin-typed Macedonian → Cyrillic
(2026-09-29).** Spar types Macedonian on a Latin layout (MAICA MAШKA, SIREWE,
SPANA]), so ~14,300 of its 17,400 silver names mixed scripts. It makes no
model calls. A Latin word is converted only when its Cyrillic reading occurs
at least twice in the other chains' Cyrillic raw strings, so the corpus
decides what counts as Macedonian. These are left as written:
- the row's own brand words, and any word that is some brand's name
  ("Milka Oreo" stays)
- size codes (AAA, XXL, LR)
- two-letter tokens other than prepositions (AA/DK/AD are codes)
- a Title-case first word, which is a brand left in an old name ("Sprint")

8,433 names were changed; the log is `data/logs/spar_names_cyrillized_*.json`.
It's conservative on purpose: unknown words stay Latin. Re-run it after a
Spar re-ingest; it's idempotent.

**`audit_category_words.py` second run (same day):** after the manual
clean-up it flagged only 15 rows, 14 of them known false alarms (Fructis
"SOS" hair line, plastic knives, Nestlé muesli bars, distilled water). They
were recorded as rejected, so future runs skip them. The detector has
converged for the current data.

**First Ramstore/Spar gold build (`build_gold_products.py sync`, 2026-09-29).**
Gold covered only Vero and KAM; Ramstore and Spar (41.7k silver rows) had
never been gold-built. Three fixes came out of three 400-row test runs, each
undone before the next:
1. **Scope filter in `sync`.** Only `cross-chain-merge` skipped out-of-scope
   departments, so `sync` would have matched 12,233 clothing, toy etc. rows
   that are never compared. `unmatched_silver_products()` now filters them
   (31,198 rows → 864 requests instead of 43,431 → 1,292).
2. **Backslash-safe parsing.** Spar writes some letters as a bare backslash
   ("MOLIV ZA VE\I" = веѓи). The model echoes it as one, two or three
   backslashes, and a single one makes the whole JSON response invalid (2 of
   11 requests failed; their items were then blind-created). `parse_response()`
   now reads escape pairs properly and doubles only a lone backslash, and
   member matching uses `_bs_key()`, which treats any run of backslashes as one.
3. **Hard size/brand guard, `compatible_groups()` / `_fits_existing()`.** One
   request holds several size blocks, and the model merged across them (Aster
   salad by the kilo with the 350 g and 800 g packs, Duni 24×24 with 33×33)
   and across brands (Stileto toothpicks into Samurai). Every model cluster
   is now split into groups with the same unit type, pack count and size and
   at most one resolved brand (an unbranded member joins the one branded group
   of its size, if there is exactly one). The largest group keeps the model's
   name and existing-product match; an existing match is refused when its
   size or brand differs. Test 3: 400/400 matched, 0 failed, 6 bad existing
   matches refused, 38 joined another chain's product.

A brand named like a common word is not automatically junk: Водавода,
Кристал (Libertas), Чипси, Супер Алва and Ideal Šipka (a dairy, not rosehip)
are real. Check the rows before deleting.

**Gotcha: a move by regex checks the whole brand, not the reviewed list.**
Patterns like "." or "КАРПЕКС" also caught rows that DO name the brand
(Bee Baby, Vanish Carpex, Gusto pastrmajlija); 18 rows had to be put back.
Before moving by regex, compare the count with the reviewed list, or move
by exact raw_string.

## Ramstore/Spar brand verification + web presence, set up 2026-09-26

Before this, 4,381 brands on Ramstore/Spar food and basket products, with 940
websites, 370 logos and 57 images. Changes, so the job can run unattended:
- `audit_brands.py validity --chains ramstore,spar`: now most-used brands first,
  resumable (`data/logs/brand_validity_progress.txt`), 5-failure stop, and
  writes as it goes: flagged ids append to `data/flagged_invalid_brand_ids.txt`
  (the file `populate_brand_web_presence.py` already skips — before this it
  was a hand-made copy of printed output, last refreshed 2026-09-07) and
  flags with reasons to `data/logs/brand_validity_flags.jsonl` for review.
  Flagging doesn't unlink or delete anything; cleaning junk brands off
  products is a separate, reviewed step.
- `populate_brand_web_presence.py --chains ramstore,spar`: only brands on
  food/basket products at those chains, most-used first, skipping flagged
  ones. Targets then: 3,441 missing website, 4,011 logo, 4,324 image. Note
  `--dry-run` still runs every DuckDuckGo search (it only skips the LLM and
  writes), so don't use it just to count — call `brands_missing()` directly.
  ~12k searches in total, so it takes several days of runs; order means the
  top brands land first.

**Brand matching reads the product now (2026-09-27).** The resolve step
(`build_silver_products._BRAND_SYSTEM_PROMPT` / `build_brand_prompt`, shared
by `backfill_silver_brands.py`, `build_silver_products.py` and
`build_catalog.py`) used to see only the brand string and a fuzzy shortlist of
existing brands, so "MAKS" on a food preservative matched the marker-pen brand
"Макс (маркер)". It now gets up to two example listings per string, and may
answer `not_a_brand: true` for SKU codes and generic words — callers then
write no alias and create no brand (`backfill_silver_brands.py` also clears
`brand_raw` and records the rows as no-brand so they aren't re-asked). Tested
on that morning's failures: MAKS and the codes (CAN208210, DY-39) came out
right; generic words that already EXIST as junk brands (Durum, Kubeti,
Aroma) and duplicates (Кока Кола vs Coca-Cola, SL vs Svislion) still match —
the model trusts the list. So a clean brand list is part of the fix: the
validity audit + a reviewed clean-up (unlink/merge) has to follow.

**Restarted 2026-09-27 (user request), after three fixes found in a 5-brand
test:** (1) the website query appended the department name, which is
Macedonian since the 2026-09-26 taxonomy cleanup — "Essence Лична нега и
козметика company" returned zero results for every brand, so websites came
back 0/N; `brand_main_category()` now returns the English `name_en` too, and
each brand is searched twice (user request): Latin name + English department
+ "company", and its Cyrillic spelling (own name or most-used Cyrillic alias)
+ Macedonian department; results are merged before verification. (2)
DuckDuckGo's bot-check page (HTTP 202, "anomaly") was parsed as "no results"
— a blocked run silently logged "found 0"; it now raises `DdgBlocked`, the
run waits 10 min ×4 then stops (resumable), and queries are spaced 3 s (0.5 s
triggered the block within a few dozen). (3) The `logo`/`image` fields here
verify DDG image results by TITLE only — the test wrote a shop's "free
delivery" banner as Flormar's logo and images from pngwing, a Russian calorie
site and pazarluk.mk (a competitor); those were reverted. Logos now come only
from `backfill_brand_images_from_website.py` (the brand's verified own site,
vision-checked); don't run `--field logo/image` here without a real image
check. Runner: `data/logs/brand-web-2026-09-27/run.sh`, in this order:
(1) `find_manufacturer_websites.py` — maker websites first (744 makers had
none; LLM picks the company's own site against its brands' products), then
each brand's page on its maker's site via "<brand> site:<maker domain>",
accepted only when on that domain and naming the brand (no LLM — correct by
construction); (2) the per-brand search above for every brand still missing
a website, brands created in the last 7 days first so new ingest brands don't
wait behind the backlog; (3) the vision-checked logo pass. Only ~357 of the
~1,400 brands with a maker lacked a website, so (2) remains the main route —
most of the ~3,300 missing are brands with no known maker. Each DDG step
retries every 20 min while blocked.

## More Gemini capacity: other Gemini models, 2026-09-26

Each Gemini model has its own free daily quota on the same key, and the model
is chosen per run with `LLM_MATCH_GEMINI_MODEL` (actor provenance records it
in `*_by_model`). Probed that afternoon: gemini-3.8/3.7/3.6/3.5-flash,
3.1-flash-lite and gemma-4-31b-it all answer on this key; the 2.5 models 404
("no longer available to new users"). The flash models returned 503
(overloaded) under load that Saturday afternoon; **gemini-3.1-flash-lite**
worked and classified 40/40 leftovers every free model had failed on (~35/40
right; misses: Durex -> misc hygiene instead of Condoms, a perfume -> misc).
It took the null-category pool from 176 to 7.

The Gemini API key now goes in the `x-goog-api-key` header, not `?key=` —
httpx puts the full URL in every HTTP error message, so the key had been
printed into 19 logs under data/logs (gitignored, never committed; redacted).

**Gotcha found the same run:** in 100-row batches, perfumes and deodorants
kept coming back with no category, but classified fine in a batch of their
own. Stage B trims a department's subcategory list by fuzzy relevance to the
batch (`trim_existing`); in a mixed personal-care batch the perfume/deodorant
subcategories got trimmed out, so the model had nothing to pick. Workaround:
`backfill_silver_categories.py --chunk 5` for the tail. The real fix (not
done) is trimming per product, or not trimming departments that fit whole.

## Brand manufacturers — `find_brand_manufacturers.py` / `apply_brand_manufacturers.py`, 2026-09-27

Fills `brands.manufacturer_id` (see services/api/CLAUDE.md "Manufacturers").
`find_brand_manufacturers.py` asks Gemini (3.1-flash-lite) who owns each
brand with 3+ products, showing its products; it writes proposals to
`data/logs/brand_manufacturer_proposals.jsonl` and touches no table
(resumable via `brand_manufacturer_progress.txt`). First run: 2,553 brands,
1,735 with a proposed maker, 62 private labels, the rest unknown.

The proposals were then reviewed one by one (web-searched where unsure) —
**about 1 in 10 brand/maker pairs where the names differ was wrong**, mostly
confident guesses for regional brands: Propomint → Alkaloid (really Esensa),
Viva juice → Knjaz Miloš (Vivaks, Skopje), Gud peanuts → Atlantic (Marbo),
Boss cigarettes → Austria Tabak (Imperial Tobako TKS), Saikebon → Nissin
(Star/GBfoods), plus stale ownership (Finlandia, Leerdammer, Lipton, the
Unilever ice creams now The Magnum Ice Cream Company, J&J consumer → Kenvue).
Many "brands" also turned out to be mixed groupings (Bibi i Bobi, Капри,
Hello, Banat…) and get no maker. The review lives in
`data/logs/brand_manufacturer_review_decisions.jsonl` (brand → maker or null,
with the reason) and company-name spelling merges in
`brand_manufacturer_merges.json`; `apply_brand_manufacturers.py` applies
proposals → decisions → merges, dry run by default. Don't apply raw
proposals without a review. Gotcha fixed there: normalizing names to ASCII
dropped Cyrillic entirely, so every Cyrillic-named maker collapsed into one
key — transliterate (`brand_logos.cyrillic_to_latin`) before normalizing.

**Store brands (built 2026-09-27).** `brands.private_label_chain_id` marks a
brand as a retail chain's own label; its `manufacturer_id` stays null (the
contract producer is unknown). **User rule: a brand being sold at one chain
only is NOT evidence** — only the chain's own statements count (its site,
LinkedIn, press interviews), or the brand carrying the chain's name. Proven
right immediately: KAM names Gusto, Milord and Sunny Fantasy as its own even
though they appeared at Vero/Ramstore too — and those Vero/Ramstore rows
turned out to be brand mix-ups (Milford tea, Gusto vegan cheese, Stela i Sani
books), since unlinked. Marked (24): KAM — Lalin, Лалин Сан, Alpiko, Bella
Farm, Solis, LeBon, Gusto, Milord, Сани Фантази, Saluti, Fiesta, Камко, Sechi
Pechi, Ома, Чардак, Gaja, Amia, Каза Кам, Dentamed, Клинко (sources: KAM's
"Наши марки" pages, its LinkedIn brand list, Club 200 interview); Spar —
Спар, Despar; Vero; Ramstore. Left unmarked on purpose: Spirit One, Rancho,
Lulu, Sanavit (KAM-only but no KAM statement), "Vita"/"Рио"/"Grande" brand
rows (mixed makers — KAM's own Vita/Rio/Grande need their rows split first),
Бел Франс (Belle France, a French brand). Kipper says it has 16 own brands
but names none; Ramstore/Vero name none beyond their own name; Stokomak's
"Del Gusto" and Žito's "5-ка", and dm's own brands (Balea, alverde, Denkmit,
babylove, Profissimo, Sundance, ebelin, SEINZ, Mivolis, dmBio...) are
confirmed but have no brand rows yet (those chains aren't in silver) — mark
them when they are. Admin: "Store brand of" picker on each Brands card.
Still to build (with the comparison screens): store-brand badge and a
"cheaper store-brand alternative at <chain>" hint.

## `move_products.py` — hand corrections that keep gold in step, 2026-09-27

For one-off corrections an admin points out ("this is shoe polish", "these
are Easter decorations"): `--to "<category>"` (a department for non-food, per
the scope rule) with `--name` / `--like`, optional `--gold-to` for a
subcategory inside a non-food department. It moves the silver rows, moves the
linked gold product when all its members agree, closes pending review items,
and records the change as the admin (`--as`, default test@example.com).
Fixing silver alone is not enough — gold keeps its own `category_id` (see
services/api/CLAUDE.md "Gold follows silver on approval").

Pattern seen in those corrections: supermarket basket items (bags, sealers,
shoe polish, egg dyes, bins) filed under Kitchen & yard or "Останато" drop
out of comparison entirely; the same product type is often split across 5-9
subcategories, so fix the group, not just the one listing.

User decision 2026-09-27: party/table basics people buy with groceries are
compared, as their own subcategories under "Домаќинство и чистење" — "Бои за
јајца" (moved from bakery), "Свеќи за торта", "Еднократни чинии", "Еднократни
чаши", "Еднократен прибор и садови" (formerly "Прибор и садови за еднократна
употреба" under Кујна и двор). Reusable glasses, kids' cups, cupcake cases and
decorative/scented candles stay in the out-of-scope departments.

## `category_cleanup/` — hand-written taxonomy cleanups, 2026-09-26

The 2026-08-31 pass that invented subcategories left the taxonomy messy:
1,614 subcategories, many near-duplicates ("Чоколада" / "Чоколади" /
"Чоколадни табла"; "Чоко кремови" / "Какао крем" / "Крем за какао и
лешник"), 169 English-only names inside food/basket departments, garbage
names ("Мраз (сув мраз/ледено оцет)" = "icy vinegar"; Флипс with name_en
"Flip-flops"; "Сокови 30Ю- 50Ю" typed on a Cyrillic layout), a "Trash Can"
row that is its own parent (so its products sat in no department), and a
3-level "Cap" tree. The duplicates also hurt classification: a model picking
between three spread subcategories filed Karuzo cream pastries as a spread.

Convention since: `categories.name` is always Macedonian, `name_en` always
English. `category_cleanup/plan_2026_09_26.py` is the plan, written by hand
after reading every in-scope subcategory with sample products (renames,
merges within and across departments, non-food moved out, structure fixes).
`category_cleanup/apply_category_cleanup.py <plan>` dry-runs by default,
`--json` writes the resolved plan for review, `--apply` runs it in one
transaction: each dropped subcategory's silver/staging/gold products,
category_aliases and review items move to the kept one, then the row is
deleted; renames run after merges; pending review items whose current and
suggested categories become equal are auto-closed. Take a snapshot before `--apply`, and pause anything that writes
`category_id` while it runs (a concurrent write to a subcategory being merged
makes the delete fail and rolls the whole plan back).

Applied 2026-09-26 in two parts: `plan_2026_09_26.py` (food/basket: 1,614 ->
1,305 subcategories, 8,679 products re-filed, 159 pending review items closed
as moot) and `plan_2026_09_26_nonfood.py` (the 7 non-food departments: 571 ->
389; their subcategories still matter because ~14k gold products built before
the scope decision sit in them). Result: 1,123 subcategories, every one with a
Macedonian `name` and an English `name_en`, no 3-level or self-parented rows.
The non-food plan also sets `SILVER_OUT_OF_SCOPE_TO_DEPARTMENT`, which moves
any non-food silver row still pointing at a subcategory to its department
(47 rows, all under "Капи"), and it moved food that had landed in
"Останато" (olives, canned vegetables, chia, winter preserves) into the
matching food subcategories. Planned "deletes" of empty subcategories must be
merges if they still have `category_aliases` (FK) — "Лепило за тост" had one.

## `products`/`product_aliases` retired, 2026-09-19 — the old pipeline is gone

The medallion `silver_products` -> `gold_products` pipeline (see the
`build_silver_products.py`/`build_gold_products.py` references throughout
this file) was always meant to REPLACE the older `products`/
`product_aliases` tables `llm_match.py`/`match.py` built — until
2026-09-19 both existed in parallel, with `products` still covering all 13
ingested chains (99,218 products, 124,457 aliases, 13,043 already
cross-chain-matched) while silver/gold covered only Vero+KAM (40,683
silver rows, 36,694 gold rows, 380 cross-chain-matched). A long-stuck
`llm_match.py cross-chain-merge` backlog run against the old table was
mid-flight when the user clarified the real intent: `products` isn't a
raw/staging table, it's the thing silver/gold replaces — confirmed live
that `receipt_lines`/`receipts`/`user_product_stats` were all genuinely
empty (0 rows, pre-launch), so the cutover was a clean drop, not a data
migration. `products`, `product_aliases`, `merge_candidates`,
`merge_candidate_members` tables are dropped; `price_observations
.product_id`, `receipt_lines.product_id`, `user_product_stats.product_id`,
`notification_log.product_id` columns are dropped in favor of
`silver_product_id`/`goldProductId`-based equivalents (`goldProductId` for
the three user-facing tables specifically — a user's own purchase
history/stats need to be chain-agnostic, which is what gold represents,
not silver). See `services/api/CLAUDE.md` for the schema/service-layer
side of this migration.

**`llm_match.py` is now PURE shared LLM-provider plumbing, not a matching
pipeline.** It used to also BE the actual `products`/`product_aliases`
matching pipeline (block-building, prompt construction, cluster parsing,
the `sync`/`consolidate`/`cross-chain-merge`/`backfill-en`/`backfill-brand`
CLI subcommands) — all of that is deleted, ~1,300 of the file's ~2,000
lines. What survived: `_PROVIDERS`/`call_llm`/`call_gemini`/
`call_openrouter`/`_post_with_retry`/`_estimate_max_tokens`/`_chunks` and
the three providers' constants (`MODEL`/`GEMINI_MODEL`/`GEMINI_URL`/
`OPENROUTER_MODEL`/`OPENROUTER_URL`/etc.) — confirmed via a real grep of
every `from llm_match import` in this directory before cutting anything,
since nearly every current script (`build_silver_products.py`,
`build_gold_products.py`, `categorize.py`, `audit_categories.py`,
`audit_brands.py`, `generate_category_suggestions.py`,
`generate_brand_descriptions.py`, `populate_brand_web_presence.py`, and
others) depends on this plumbing, not the old matching logic. The three
`call_*` functions' `system_prompt` parameter lost its default value
(used to default to `_SYSTEM_PROMPT`, the old product-matching prompt) —
confirmed live that every real caller already passes its own system
prompt explicitly (the exact fix `audit_brand_consistency.py`'s own
CLAUDE.md section already documents needing), so the default was
genuinely dead weight, not a real behavior anyone relied on.

**`match.py` deleted outright** — its `Catalog`/`Product`/`create_product`/
`load_catalog`/`unaliased_strings`/`write_alias`/`apply_known_aliases`
were all `products`-table-specific, and once `llm_match.py`'s own import
of it and `run_daily.py`'s `apply_known_aliases()` call were both removed,
nothing referenced it at all.

**`run_daily.py`** no longer calls `apply_known_aliases()`/
`apply_known_categories()` — no silver/gold equivalent needed:
`build_silver_products.py` resolves each chain's own rows directly at
classification time, it doesn't need a daily "apply already-known"
inheritance pass the way the old per-alias-cache design required.
`run_daily.py` is now just archive -> reseed stores -> parse, matching its
own docstring's original "cheap, unconditional" framing more literally
than before.

**`run_llm_pipeline.py` deleted outright** — every step it chained
(`llm_match.py sync`/`consolidate`/`backfill-en`, `categorize.py`
`apply_known_categories`, `llm_match.py cross-chain-merge`,
`audit_price_outliers.py`, `audit_brand_consistency.py`,
`audit_en_names.py`) was old-table code, now gone. The
`services/api`/`ingest-scheduler` module's 12:00 daily trigger for it is
also removed (see `services/api/CLAUDE.md`). Deliberately NOT replaced
with a new scheduled job for `build_silver_products.py`/
`build_gold_products.py` — the user's own framing ("chain by chain as time
passes") describes a deliberately-paced, manually-invoked rollout, not a
blind nightly cron that would burn LLM quota against every chain at once.
Add real scheduling once that pacing is actually decided — flagged as
follow-up, not silently skipped.

**`categorize.py`**: `apply_known_categories()` (the
`products.categoryId`-via-cross-chain-match-inheritance backfill) and
`uncategorized_products()`/`classify_products()` (the direct-by-name
classification pass for products with no category) are both removed —
both queried/wrote the old `products` table directly, with no silver/gold
target that makes the same shape of sense (`build_silver_products.py`
already classifies every silver row fresh at creation time, no
inheritance step needed). **Known, real, NOT silently dropped gap**: there
is currently no silver_products-targeted equivalent of the old
"classify whatever still has no category, directly by name" pass — 988
`silver_products` rows have `category_id is null` as of 2026-09-19.
Flagged as real follow-up work (would need a `classify_products()`
rebuilt against `silver_products`, reusing the still-shared
`build_classify_prompt()`/`parse_classify_response()`/
`load_subcategories()`/`trim_existing()`/`_CLASSIFY_SYSTEM_PROMPT` this
file keeps for exactly that reuse — `generate_category_suggestions.py`
and `build_silver_products.py` already import all five directly, don't
remove them just because their old caller is gone).

**Real, separate bug found and fixed in the same pass, not just a
deletion**: `consolidate_subcategories()` (still-live, still-shared
category-taxonomy maintenance, called from `categorize.py`'s own CLI —
NOT retired, this one's genuinely still needed) had a stray
`update products set category_id = ... where category_id = any(...)`
left over from before the silver/gold split existed — harmless while
`products` still existed alongside silver/gold, but would have thrown a
bare SQL error the next time two subcategories got merged, now that the
table is gone. Fixed by reassigning both `silver_products.category_id`
AND `gold_products.category_id` instead — subcategory merges need to
repoint whichever of the two tables currently reference the
merged-away category, not just one.

**`find_exact_duplicates.py`/`find_fuzzy_duplicates.py` ported to the gold
layer, not just retired** — these two are what keeps `apps/web`'s
`/admin/merge-candidates` review queue populated (see
`services/api/CLAUDE.md`'s Merge review section), so simply deleting them
would have silently dropped a real safety-net feature the user explicitly
valued enough to build a whole review UI around (a real bad
0.95-confidence auto-merge was found live earlier this project). Both now
target `gold_products` (via `build_gold_products.py`'s own
`single_chain_gold_products()`/`group_merge_candidates()` — the gold-layer
equivalents of the old `llm_match.py` functions these files used to
import) and write to the new `gold_merge_candidates`/
`gold_merge_candidate_members` tables (see `services/api/CLAUDE.md`)
instead of the old ones. `find_exact_duplicates.py` additionally gained
`member_chain_slugs()` (a small helper resolving a gold product's already-
linked chains via `silver_products_gold_product`, for the same
reviewer-context display the old version got for free from `product_
aliases.chain_id` — a gold product has no chain of its own, so this has
to be a join through its members instead), reused by
`find_fuzzy_duplicates.py`'s own dry-run output too. **Verified live, not
just type/import-checked**: a real `--dry-run` found 148 exact-duplicate
gold-product groups (including genuine cross-chain cases the old pipeline
hadn't caught yet, e.g. "Острило за ножеви"/knife sharpener at both
kam+vero as two separate gold products with identical text — exactly the
class of gap this detector exists to catch) and a real non-dry-run queued
all 148 into `gold_merge_candidates`/`gold_merge_candidate_members`
correctly; a second run confirmed idempotency (0 queued, 148 already-
queued skipped). `find_fuzzy_duplicates.py --dry-run` found 227 real fuzzy
pairs (score >= 95), including the same known adjective-only false-
positive class (garment sizes, egg sizes, product-line color variants)
the original version's own docstring already documents as an accepted
tradeoff — a human reviews every suggestion, nothing here auto-merges.

**`audit_price_outliers.py`/`audit_brand_consistency.py`/
`audit_en_names.py` retired (stopped running/scheduling), NOT ported.**
All three are `products`-table-specific — confirmed each still imports
cleanly (they only ever needed `llm_match.py`'s shared plumbing, which
survived the cut), so the files are left in place as historical reference
rather than deleted outright, same precedent `build_catalog.py`'s own
"dropped, do not re-run" note already set — but their actual SQL still
targets the now-dropped `products` table, so running any of them would
just error. Unlike the merge-candidate detectors above, none of these
three feed a live `apps/web` UI surface tied to their SPECIFIC output
table (they only ever downgraded confidence for `llm_match.py`'s own
`reresolve()`, which is also gone) — building real gold-layer equivalents
(a price-outlier audit against `gold_products`+`silver_products_gold_
product`+`price_observations.silver_product_id`, a brand-consistency
audit against `silver_products.brand_id`, an English-name audit against
`silver_products.canonical_name_en`/`gold_products.canonical_name_en`) is
real, valuable follow-up work — flagged here explicitly rather than
silently losing the capability.

## reference/

`reference/vero_scrape.py` is pre-repo exploratory code, not wired into
anything — see `reference/README.md` for what it's kept for (the real
Cyrillic column-header mapping and size regex, needed by `parse.py`).

## Product line is the brand, 2026-09-30

User decision: a maker's named product line is the brand, and the maker
is its `manufacturer_id`. Examples: Activia and Actimel (Danone), Belriso
and Monte (Zott), Bajadera and Dorina (Kraš), Eurokrem (Swisslion-Takovo),
Lindor (Lindt), Plazma (Bambi), Elseve (L'Oréal), Kumova (Tikveš). A
generic descriptor is not a line: Grand's "ИНСТАНТ" and Insta Grand stay
under Гранд Кафа, and the Инстагранд brand was merged into it.

Why this matters: chains write "DANONE AKTIVIA", "АКТИВИА", "ЗОТТ БЕЛРИСО"
or "БЕЛРИСО ЗОТТ". When one chain lands on the maker and another on the
line, the gold builder's brand guard refuses the cross-chain match. During
the 2026-09-30 sync, most refusals traced back to exactly this.

What was done:
- A scan for rows filed under a maker brand whose raw text names another
  brand of the same manufacturer moved 495 rows into 87 line brands. The
  log is `data/logs/brand_maker_to_line_*.json`.
- Pairs that only matched on a generic word were skipped: "шумско" ≠
  Šumi, "rajs kejk", "газоза", and a plain Carlsberg can ≠ Tuborg.
- Maker → line routes for future ingests live in `brand_rules.py`.
- A second scan for names or aliases shared by two brands found about 130
  conflicts. Fixes: Jogobella/Jogood off "Јого", Raffaello off Ferrero
  Rocher, Chips Way off PepsiCo's Čipsi. Gurman (Serbian ketchup) and
  Gurmano (Krivogaštani ajvar) are two companies whose names had been
  swapped.

## Gold size/brand guard hardening, 2026-09-30

Most bad gold groups came from missing sizes rather than from the model:
- `normalize.parse_size` only knew Cyrillic units. Spar's "250GR", "1.5L"
  and "500ML" parsed to no size at all, and ~9k silver rows had
  `size_value` NULL. The guard treats two NULL sizes as equal, so six
  margarine brands, mince and mushrooms merged. Latin units (G/GR/KG/ML/L)
  and Spar's "6h0.33l" multipack sign are now parsed. 9,539 rows were
  backfilled; the log is `data/logs/silver_sizes_backfilled_*`.
- Promotional multipacks now set `package_count`: "5+1 ГРАТИС", "4+2", "1/6"
  and an "N/1" (2-24) next to a real weight or volume ("18Г 8/1",
  "СЕТ … 4/1 0.5Л"). Count sizes like "ВЛАЖНИ 72/1" are untouched.
- `_fits_existing` now checks the rows already in the gold product, not
  only its own brand and size columns. An unbranded, sizeless product
  had been taking every branded row offered in later requests.
- Brands are compared by family, `coalesce(manufacturer_id, id)`. A maker
  and its lines (Bako/Supremo, Štark/Soko Štark) can share a product, but
  different companies never do. This keeps the product-line-is-the-brand
  policy from blocking real matches. Set `manufacturer_id` on a new line
  brand, or the guard won't know it belongs to its maker.
- `apply_group` gives the existing-product match to whichever split part
  fits it, not only the largest part.
- `sync` aborts after 2 consecutive quota 429s and never blind-creates
  after an abort. Uncovered items stay unmatched for the next run.
- `llm_match._post_with_retry` retries 5xx errors, and non-lite Gemini
  models get 16k of thinking headroom in `maxOutputTokens`.

## Variants are separate gold products, 2026-10-01

This was a user decision. A gold product is one exact variant: scents,
flavors, colors, fat %, sparkling vs still, size grade, red vs white, and
refill vs device are all different products. Enforced in two places:
- **The prompt.** Each listing is shown with its `[chain]`, plus explicit
  variant examples and the rule that a chain lists a product once.
- **The guard.** `_split_same_chain` (inside `compatible_groups`) and
  `_fits_existing` refuse two rows from the same chain in one gold
  product unless `_same_listing` says they're the same listing: same
  words in any order, after dropping promo words (АКЦИЈА, ГРАТИС,
  (КРАТОК РОК), parentheses) and bare units (КГ, ГР); abbreviations
  ("ЦРВ."); one typo or swapped letter pair in a 5+ letter word.
  "газирана" vs "негазирана" stays different.

The cleanup split 2,194 variants out of 1,866 existing gold products,
logged in `data/logs/gold_variants_split_*.json`. The part kept is always
the one with the most chains, so no cross-chain comparison was lost.
The same day the 129 old `gold_merge_candidates` were reviewed one by one
with the user: 16 merged, 113 rejected
(`data/logs/merge_pairs_reviewed_*.json`).

**Maintenance scripts added 2026-10-01.** These are the tools behind the
cleanups above, now in the repo:
- `split_bad_gold_groups.py`: brand-family, size, category, price and
  catch-all splits.
- `split_gold_variants.py`: one gold product per variant.
- `brand_fix_ops.py`: brand moves, merges, renames and aliases from a
  JSON list.

All three dry-run by default and log to `data/logs`.

**Daily gold run, from 2026-10-01**: `run_gold_daily.sh` is in the user's
crontab at 09:07 and needs no Claude session. It runs sync (stops itself on
quota errors), then `cross-chain-merge` if sync finished, then the variant
and bad-group splits (both skip anything a person approved), the gold
brand sync, the counts and a snapshot (last 3 kept). It logs to
`data/logs/gold_daily_<date>.log`. Check that log, not a session.

## `quality_checks.py` — daily read-only quality report, 2026-10-01

Replaces the by-hand checks Claude sessions used to run. `run_gold_daily.sh`
runs it before the snapshot. It writes `data/logs/quality_<YYYYMMDD>.json`
(per check: count, up to 20 examples with ids and readable fields) and
`quality_<YYYYMMDD>.md` (one line per check, change vs the most recent
earlier report, grown checks first, errors above everything). It makes no
LLM or network calls, and the connection is set `read_only`. A failing
check is recorded as an error and the rest still run. A check whose
table is empty is marked "skipped", not 0. The script always exits 0.

27 checks, keyed `c01`-`c08` (categories), `b09`-`b15` (brands),
`s16`-`s21` (silver), `g22`-`g27` (gold). Each one reuses the existing helper
instead of copying it: `categorize.out_of_scope_main_ids` (c05/c06 report an
error, not 0, if a department was renamed), `_script_normalize` + c->k,
w->v, x->ks (b11/b13), `brand_rules.is_blocked_brand_name` (b12),
`rebuild_silver_names.stale_ids` (s18), `normalize.parse_size` (s19),
`audit_silver_products.is_grounded` (s20) and
`build_gold_products._same_listing` (g25). Thresholds are named constants
at the top.

Decisions worth knowing:
- **c08** skips gold whose category is a subcategory of the department its
  members point at. Out-of-scope silver sits on the department and pre-scope
  gold kept its subcategory, by design (see "Comparison scope" above). It
  also skips out-of-scope members whose gold sits in any out-of-scope
  department (never compared). It still flags gold in an in-scope category
  over out-of-scope members, because that puts non-food into comparisons.
  On the real database (2026-10-01) this took c08 from 2,469 to 22: 18 of
  those are non-food gold in food categories, 4 are plain mismatches.
- **c04** strips only plural endings plus the feminine "а", not "о"/"е",
  so "Слатки" (sweets) and "Слатко" (jam) aren't reported as duplicates.

**Brand alias cache only stores spellings (2026-10-01).** b13 found 104
aliases like "GR" -> Golden Rose, "ВОДА" -> Водавода, "ALOE VERA" -> Garnier,
"Bejk" -> 7Days. Each was right for the listing it came from: the model
matched it with that product in front of it. But `brand_aliases` is a
global rule with no chain or product context, so `known_brand_id()` then
gave that brand to every later listing with the same text, without asking
the model. 85 were removed (log
`data/logs/brand_aliases_removed_generic_20261001.json`). 19 were kept on
purpose: SL/СЛ, VITAM., Перут., DR.Š, H$Š, MAČ/FJUЖN and the Disney
characters, so b13 sits at 19.

`write_brand_alias()` now calls `brand_rules.is_cacheable_alias()`. It
caches only text that spells the brand's own name, using the same
`is_alias_spelling()` that b13 uses, and never 1-2 character codes. Anything
else is still matched by the model on every run, just not remembered.
Reviewed scripts that write aliases on purpose (`brand_fix_ops.py`,
`brand_cleanup/`) don't go through this check. Of the 11,407 aliases left,
777 wouldn't pass today. Many are fine product lines ("Ред Лабел" -> Johnnie
Walker) or spellings the ratio misses ("Čibo" -> Tchibo), but some look
wrong ("Ема" -> Ева, "ШТИП" -> Млекара Штип). They're untouched; b13 only
flags those that show up across 3+ other brands.
- **b13** treats an alias as a spelling of its brand only if it contains the
  brand's name or is within `ALIAS_SPELLING_MIN_RATIO`. A bare part of the
  name ("ЕКСКЛУЗИВ" for Чоко Ексклузив, "БОБ" for SpongeBob) is exactly the
  risky kind, so it's checked.
- **b15** counts distinct non-null manufacturers per normalized URL, so
  KAM's private labels sharing KAM's own page aren't flagged.
- **s21** ignores words with digits (article codes like "20ЦМSCW018").
- **g26** joins prices on silver's identity `(chain, raw_string)`, not
  `silver_product_id`: on the fixture only 22k of 162k raw entries carry
  that id. It reads `price_observations` (median across stores on the
  latest day) when that table has rows, else `raw_entries` (the db-fixture
  extract). It also reports `compared`, the number of gold products priced
  at 2+ chains.

**First run, on the `db-fixture` extract (2026-10-01; no brands, categories,
aliases or manufacturers, so c01-c06, b09-b15 and s18 were skipped):**
c07 0, c08 12,824*, s16 0, s17 0, s19 0, s20 384, s21 1,099, g22 0,
g23 43*, g24 0, g25 0, g26 99 of 4,396 compared, g27 0. *Inflated by the
missing tables:
- c08: 12,820 of the 12,824 are single-department member categories,
  almost certainly the 7 out-of-scope departments. The exclusion above
  needs the categories table, which the fixture doesn't have.
- g23: brand family falls back to `brand_id` with no manufacturers table,
  so maker/line pairs (Podravka/Dolcela) count. Some hits are real anyway:
  HiPP vs Bebivita, Tikveš Лозова vs Кумова.

s20's 384 are real: packaging words turned into names ("Пластично шише"
for PVC boxes, "Шише" for jugs), plus the Nena/Маја pan mix-up. Most of s21
is Spar words `cyrillize_spar_names.py` left Latin, plus homoglyphs
("Бананa" with a Latin a, "Пralini").

Tests: `uv run pytest` (pytest is a dev dependency). Each test builds a
throwaway schema copying the real tables without foreign keys, first on
the search_path, so it never sees or touches real rows. Tests need
`DATABASE_URL` with the drizzle migrations applied and are skipped
without it. There's one test per check, with rows that trigger it and
clean rows that must not, plus runner/report tests.

## Price outliers and rejected pairs, 2026-10-01

- **g26 compares regular prices.** With the current price, 27 of the first
  99 flags were just promos. Of the 76 left, a by-hand review split 58
  wrong matches into 63 new gold products and kept 18 real price
  differences. Typical wrong matches: a 5-den bottle deposit matched to the
  beer, generic names ("Чадор", "Шнола"), unbranded vs branded, gift box or
  2-pack vs single. The log is
  `data/logs/gold_price_outliers_split_20261001.json`.
- **Merges respect rejected pairs.** `apply_gold_merge()` refuses a pair
  that a person rejected (`gold_merge_candidates` with status `rejected`,
  `build_gold_products.rejected_pair()`). Each split above is recorded that
  way. Before this, the daily cross-chain merge could re-merge any reviewed
  pair.
- **The drizzle migrations don't match the real database.** A database built
  from `services/api/drizzle/*.sql` (CI, `smetka_qc_test`) has no
  `gold_merge_candidates`/`gold_merge_candidate_members`, and still has the
  dropped `products`, `product_aliases` and `merge_candidates`. Some changes
  were applied to the real database by hand without a migration. Fix this
  with a catch-up migration before relying on a fresh setup.
- **Croatian decimal comma.** `parse_hr._num` read "0,9" as 9. Every comma
  number in the HR files is a decimal, and 8,816 Lidl anchor prices were
  10× too high. Fixed, and the archive was re-parsed.

## `multi-chain-merge` — gold products that already span chains, 2026-10-01

**The gap.** `cross-chain-merge` only considers single-chain gold products
(`single_chain_gold_products()`). Once two chains share a product, say Vero
+ Ramstore, it can never join KAM's or Spar's product for the same thing,
and two partial groups never merge. A check that day found 442 KAM branded
products with a same-brand, same-size twin at all three other chains, and
for 151 of them those twins were already matched, into different gold
products (Brilijant sunflower oil 1 L, Gliss Oil Nutritive 400 ml, Chio
paprika chips 130 g, Elit rye rusks 180 g). Only 12 products spanned all
four chains.

**The pass.** `build_gold_products.py multi-chain-merge [--provider] [--like]
[--limit N] [--dry-run]` merges gold products whose chain sets don't overlap
({kam, spar} + {vero, ramstore}, or {kam} + {vero, ramstore}) and leaves
the rest alone. It adds no parallel merge path:
- **Candidates**: `gold_products_with_chains()` (every in-scope gold product
  with at least one member, same out-of-scope filter as
  `single_chain_gold_products()`, plus its chain set and every `[chain] raw`
  listing), blocked by `group_merge_candidates(require_brand=True,
  brand_key=_family)`: category + unit type + size + package size + brand
  **family** (`coalesce(manufacturer_id, id)`). Brandless products are never
  candidates. `multi_chain_groups()` then drops any product with no
  chain-disjoint partner in its block, so a product that shares a chain with
  everything else is never sent to the model.
- **Judgment**: `pack_merge_groups`, the provider call and
  `parse_merge_response` are the existing ones. The prompt is
  `_MERGE_SYSTEM_PROMPT` plus a paragraph saying products may list several
  chains and only chain-disjoint products can merge; `build_multi_merge_prompt`
  shows each product's chain count and every raw listing with its chain.
- **Applying**: `apply_multi_chain_merge()` keeps the product with the most
  chains (not necessarily the model's `keep_id`), re-reads chain sets from the
  database (earlier merges in the same request change them), skips anything
  whose chains overlap the keeper's, and calls `apply_gold_merge()` one
  product at a time, so `rejected_pair` and `_fits_existing` still apply.
- **Safety**: stops after 2 consecutive 429s (or 5 consecutive failures),
  commits per request, and writes
  `data/logs/multi_chain_merge_<timestamp>.json` with each merge's
  before/after listings. `--dry-run` prints the first 3 prompts and makes no
  calls.
- `run_gold_daily.sh` runs it right after `cross-chain-merge`, under the
  same "sync finished" condition.

**Limit worth knowing** (partly closed by "Cross-chain variant guard" below, which refuses conflicting variant words and sibling product lines across chains). `_fits_existing` only refused a *same-chain*
different listing. Two products on **disjoint** chains that are different
variants of the same brand and size (Nivea plain vs Deep Men) look identical
to the guard; only the model and the prompt's variant rules stop them. Run
`--dry-run` and a small `--like`/`--limit` pass first, and review the log.

Tests: `tests/test_multi_chain_merge.py` (fake caller, no network). It creates
`gold_merge_candidates`/`gold_merge_candidate_members` itself because the
drizzle migrations don't (see "Price outliers and rejected pairs").

## Cross-chain variant guard, 2026-10-01

**The gap.** The same-chain rule (`_same_listing`) can't see variants that
sit on *different* chains. The first `multi-chain-merge` run (2,360 merges)
had about 4% wrong on a hand-reviewed sample, all one kind: same brand
family, same size, different product (Lino with rice vs whole grains;
Nektar Life vs Family; lean peas vs lean beans). The first 75 reviewed results are
`tests/fixtures/merge_review_20261001.json` (3 wrong with `odd_one_out`, 72
right).

**Two deterministic rules, no model call**, both applied by
`_fits_existing()` (so `sync`, `cross-chain-merge` and `multi-chain-merge`
get them through `apply_gold_merge()`/`apply_group`) and, for the groups a
model cluster is cut into, by `compatible_groups()` via `_split_cross_chain()`:

- **Brand line rule** (`variant_guard.brands_conflict`, names from
  `_BRAND_NAMES` in `load_brand_families()`). Two *different* resolved brands
  in one family are refused only when **neither** listing's text mentions the
  other's brand (canonical_name, canonical_name_en or any
  `brand_aliases.raw_text`, script-folded; any word of a name counts, with
  inflections, a clipped form like ЧИПС for Чипси, doubled letters and a
  one-letter slip in 6+ letter words tolerated). The first version
  ("maker-level = brand name equals manufacturer's") gave ~65 false alarms
  on a real dry run, because chains file one product under the maker at one
  chain and under the line at another (Vero "ЧИПС МАРБО ЧИПСИ" = Marbo,
  Ramstore = Čipsi; Nivea/Labello, Lindt/Lindor, Life/Life Premium). Now
  Vero's text names Čipsi, so it merges; TEREA vs ХЕЕТС, Beefeater vs Malfy,
  Life vs Family name only their own brand and are refused. Placement in
  `split_brand_conflicts()`: biggest brand first, each listing into the first
  group it doesn't conflict with, unbranded listings ride with the first.
  **Maker-level exemption** (`_MAKER_LEVEL`): a brand whose name equals its
  manufacturer's (Podravka, Bimilk, Vindija, Nestle) never conflicts with a
  sibling brand. The second review showed chains file Dolcela pudding under
  Podravka at Spar and under Dolcela at Ramstore with neither text naming
  the other; without the exemption 13 correct merges were refused, with it 4
  wrong ones (Vemilk/Bimilk, Delish/Gurman, ...) slip through. Two real
  lines of one maker still conflict when neither is the maker's own name.
  Known gap: if a line-brand listing names the maker, the pair merges even
  when the line differs (Badel Rumba vs Badel domestic rum).
- **Variant-token rule** (`variant_guard.py`). Curated groups of mutually
  exclusive members (grains, legumes, flavors/scents, chocolate type,
  colors, meats, oils, sparkling vs still, sheep/cow/goat milk, and the
  Life/Family product line), plus strength percentages: every `N%` on one
  side at least 2 points from every one on the other (50% vs 100% juice,
  40% vs 50% rakija) conflicts; chains report fat/alcohol loosely (14.9 vs
  15, 3.2 vs 3.5), so smaller gaps and a side without one don't. Two listings conflict when, in one group, each names a member the
  other doesn't. A missing word is never a conflict, nor is a shared one.
  Text is folded first (`variant_guard.fold`: Spar's Latin and Cyrillic to one
  ASCII alphabet, ш/с -> s, ч/ц -> c, ...; `categorize._script_normalize`
  isn't used because it maps ш to "sh" while Spar writes "S", and it glues
  words around punctuation). Stems under 4 letters match whole words only.
  `split_variant_conflicts()` returns the biggest cluster first, with
  listings that name no variant riding along, so a lone odd listing is the one
  split off. Add a group member only with a real conflicting pair, and
  run `tests/test_variant_guard.py`: no correct fixture merge
  may be refused.

**Fixture result** (185 cases: 30 wrong, 155 right; everything after the
first 75 carries brand/brand_en/manufacturer and exercises both rules): 22
of 30 wrong merges refused, each split at its `odd_one_out`; 154 of 155
correct merges kept. The 9 misses are `xfail(strict)` in
`tests/test_variant_guard.py::IMPOSSIBLE`, with reasons: Badel Rumba x2,
Milka-Oreo vs Oreo, Gillette ProGlide vs Fusion (a line word only one side
has, the other side names the maker); Vemilk/Bimilk, Delish/Gurman,
Bebivita/HiPP, Go Nutri/Vitalia (the price of the maker-level exemption
below); and Бију vs Б.У. (one brand, two spellings; refused wrongly, a
brand-alias fix). On the `db-fixture` extract
(no brands, so only the variant rule), 10 of 4,396 existing multi-chain gold
products were flagged; the one clear false positive (вишна vs цреша) was
fixed by making them one member. The first real dry run, with the old
brand rule, flagged 89; ~65 were false alarms, the variant rule alone flagged
7, all correct.

**`build_gold_products.py recheck-merges [--dry-run | --apply]`** runs both
rules over existing multi-chain gold products (dry run by default). Listings
that fail go to new gold products (the part with the most chains stays),
each split is recorded as a rejected `gold_merge_candidates` pair
(`record_rejected_pair`, so `rejected_pair()` blocks re-merging) and logged to
`data/logs/recheck_merges_<ts>.json`. Gold products with an approved merge
candidate or an ok `quality_reviews` verdict are skipped, as in
`split_bad_gold_groups.py`. Run `--dry-run` on the real data and read the
log before `--apply`.

Tests: `tests/test_variant_guard.py` (fixture, pure, brand-line and word rules),
`tests/test_cross_chain_guard_db.py` (brand names/mentions, recheck; creates
`gold_merge_candidates` itself, see "Price outliers and rejected pairs").
