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
   `ARCHIVE_ROOT/manifests/{date}.json`. **No parsing.** Wired to
   `adapters/vero.py` + `adapters/kam.py` + `adapters/ramstore.py` +
   `adapters/kipper.py` + `adapters/stokomak.py` via the `CHAINS` dict. Exits
   non-zero (after writing the manifest) if any chain returns zero files, so
   a cron failure is visible. Verified live: 480 Vero + 86 KAM + 37 Ramstore +
   164 Kipper files 2026-08-28 (0 errors); 2,232 Stokomak files 2026-08-29 (0
   errors — this one straddled midnight, see "spans two manifest days" below).
   A target is normally `(label, url)` for a plain GET, but **Kipper's price
   data needs a POST body** (confirmed live: an identical request as GET
   returns zero rows — its admin-ajax.php DataTables endpoint only reads
   `$_POST`) — see `adapters/base.py`'s 3-tuple `(label, url, post_data)`
   extension and `fetch()`'s `client.post(...) if post_data else
   client.get(...)` branch. When adding a 6th chain, check whether its price
   endpoint is a plain GET before assuming the 2-tuple form is enough.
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
2. **`parse.py`** — read blobs (via that day's manifest), produce
   `price_observations` rows (`product_id` left `NULL` — matching is
   separate, later), write to Postgres via `parsers/vero.py`/`parsers/kam.py`/
   `parsers/ramstore.py`/`parsers/kipper.py`. Idempotent and re-runnable over
   any date range (`ON CONFLICT (store_id, raw_string, observed_on) DO
   UPDATE`, `product_id` excluded from
   the update so a re-parse never clobbers a match). **Bulk-loaded, not
   row-by-row**: a naive per-row `INSERT` was still running after several
   minutes on one day's archive (~373k rows across both chains) — every
   chain/day batch goes through an unlogged staging table via `COPY`, then one
   upsert statement. Even so, a full day currently takes ~14-15 minutes,
   almost entirely CPU-bound in `pdfplumber` table extraction across KAM's 86
   PDFs x 162 pages each (`user` time ≈ `real` time — not a DB or I/O
   bottleneck, so batching further on the write side won't help; the fix if
   this ever needs to be faster is parallelizing across stores, not touched
   yet). **`price_observations.store_id` is `NOT NULL`** — a store not yet in
   `stores` is skipped with a warning, not silently dropped, but nothing gets
   written for it (see `seed_stores.py` below for why this matters more than
   it sounds like it should).
3. **`run_daily.py`** — the actual job cron/DSM Task Scheduler should call:
   `archiver.py` → `seed_stores.py` → `parse.py` (today only), in that order.
   Each step is also runnable standalone. See "seed_stores.py runs daily, not
   once" below for why step 2 has to precede step 3 every single day, not
   just at initial setup.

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
  price-check platform — worth checking whether any of the still-uninvestigated
  chains (Tinex, Zito, Kitgo) embed the same "proverkanaceni.mk" vendor
  before assuming each one needs a from-scratch investigation the way this
  one did. Store roster from a `<select name="org">` (ids not dense — jumps
  14 -> 16, no address available, same gap as `kipper.py`). Price data is a
  paginated HTML table capped at 100 items/page server-side (unlike Kipper,
  an oversized `perPage` doesn't return everything at once) — see the
  archiver section above for why `discover()` computes the page count from
  page 1's "showing X of Y" text instead of probing.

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

## reference/

`reference/vero_scrape.py` is pre-repo exploratory code, not wired into
anything — see `reference/README.md` for what it's kept for (the real
Cyrillic column-header mapping and size regex, needed by `parse.py`).
