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
   `adapters/vero.py` + `adapters/kam.py` via the `CHAINS` dict. Exits
   non-zero (after writing the manifest) if any chain returns zero files, so
   a cron failure is visible. Verified live 2026-08-28: 480 Vero files + 86
   KAM files, 0 errors.
2. **`parse.py`** — read blobs (via that day's manifest), produce
   `price_observations` rows (`product_id` left `NULL` — matching is
   separate, later), write to Postgres via `parsers/vero.py`/`parsers/kam.py`.
   Idempotent and re-runnable over any date range (`ON CONFLICT
   (store_id, raw_string, observed_on) DO UPDATE`, `product_id` excluded from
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

`adapters/base.py` documents the contract:
`discover(client: httpx.Client) -> list[tuple[str, str]]` (label, url).
Fetching, retrying, and storage all live in `archiver.py`; parsing a blob into
rows will live in `parse.py` once it exists. An adapter should never grow a
`fetch`/`save`/`parse` method of its own — if you're tempted to add one,
that logic belongs in the shared file instead, one level up.

- `adapters/vero.py` — static HTML, discovers store ids from `index.html`
  then walks `{store}_{page}.html` until a 404.
- `adapters/kam.py` — dated PDFs at `{YYYY}/{MM}/{DD}/{store}.pdf`. **Not**
  discovered by probing a numeric store-id range (KAM's ~86 store ids aren't
  a dense sequence — observed ids include 40, 46, 73) — the real store
  roster and each store's exact current-day file path come from a JSON API,
  `POST https://kam.com.mk/ShopsWeb/LoadShopList` (no auth, verified live
  2026-08-28), which `discover()` calls directly. That response also carries
  each store's Name/Address/City/Coordinates — not persisted anywhere by
  this adapter (adapters only return `(label, url)` pairs, per the contract
  above), but worth remembering when the manual price-list-id ->
  physical-store cross-referencing in `docs/SPEC.md` §5 gets built; KAM may
  turn out to need much less manual work than Vero there. `discover()` takes
  an extra optional `for_date` (unlike `vero.py`) specifically so backfilling
  (see below) can call it per-day without re-deriving the store list —
  `archiver.py`'s generic `discover(client)` call still works since
  `for_date` defaults to today (in which case it trusts the API's own file
  listing exactly, rather than reconstructing a path).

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
