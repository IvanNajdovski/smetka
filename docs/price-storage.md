# Price storage: listings, prices and store spans

Status (2026-11-03): the new tables are the price store. `parse.py` writes
them through `services/ingest/price_store.py`, and every reader (API
services, quality checks, ingest scripts, `scripts/db-fixture.sh`) reads
them. `price_observations` is frozen at the 2026-11-01 backfill, read by
nothing but `migrate_price_spans.py --verify-only` and the benchmark, and
waits to be dropped (step 7).

## The layout

```
raw_products   one row per listing a chain publishes (chain, raw_string)
stores         + store_no: a small number (1, 2, 3...) next to the uuid
store_days     one row per (store_no, day) whose price file was parsed
prices         one row per distinct price of a listing
price_stores   one row per unchanged period of a price at a store
```

- **`raw_products`**: `id`, `chain_id`, `raw_string` (unique together),
  `description`, `barcode`, `chain_sku` (latest seen), `silver_product_id`,
  `first_seen`, `last_seen`. The text, its trigram index and the silver link
  live here once per listing. Quality check p31 ("waiting for silver")
  becomes `raw_products where silver_product_id is null`.
- **`stores.store_no`**: an identity integer, so the link rows stay narrow.
  New stores get the next number automatically (`seed_stores.py` inserts
  named columns). The uuid stays the key other tables reference.
- **`store_days`**: written for every store file the parser reads, even an
  empty one. It tells "not listed that day" from "not archived that day".
- **`prices`**: `id`, `raw_product_id`, `chain_id`, `price`, `unit_price`,
  `regular_price`, `discount_pct`, `is_promo`, `promo_start`, `promo_end`,
  `in_stock`. One row per distinct set of values of a listing
  (`UNIQUE NULLS NOT DISTINCT`), shared by every store and period that had
  them: a chain that prices nationally stores a price once, not per store.
- **`price_stores`**: `price_id`, `store_no`, `first_seen`, `last_seen`. A
  span means the store listed that price on every parsed `store_days` day
  from `first_seen` to `last_seen`. The price at store S on day D is the
  span of S with `first_seen <= D <= last_seen`.

**Span rule (user decision, 2026-11-01):** a listing missing from a store's
file gets no row and ends its span; when it comes back, a new span starts,
even at the same price. So the tables alone say exactly when a listing was
on a store's list. A store file missing from the archive is not a gap: that
day isn't in `store_days`, and spans continue across it.

## Results

Same data (11,858,228 daily rows), the same sampled products, stores and
dates, warm cache, median of 7 runs. Reports in `data/logs/`:
`price_storage_old_20261101T123152Z.md` (old), `price_storage_new_20261101T142419Z.md`
(final). The intermediate one-table spans layout was measured too
(`price_storage_new_20261101T124909Z.md`).

| | Old: `price_observations` | Spans in one table (intermediate) | **Final** |
|---|---|---|---|
| Rows | 11,858,228 | 3,829,320 spans | 205,784 listings, 270,665 prices, 3,829,320 store spans, 3,711 store-days |
| Size incl. indexes | 6,243 MB | 1,353 MB | **435 MB** (83 + 49 + 303 + 0.3), 14× smaller |
| Receipt match | 1.68 ms | 0.79 ms | 1.07 ms |
| Watchlist, one gold product | 0.49 ms | 0.63 ms | 0.94 ms |
| Latest price, page of 50 | 5.96 ms | 16.0 ms | 1.83 ms |
| Product price history | 0.65 ms | 1.04 ms | 1.05 ms |
| Chain daily average | 577 ms | 137 ms | 198 ms |
| Write one chain-day (148,520 rows) | 30.9 s | 11.7 s | **7.0 s** (134,818 spans extended, 13,702 new) |

Every query gives the same answer in both layouts: the five benchmark
queries, plus the receipt match on 300 random store-days × 40 products and
the latest price of 5,000 products.

Distinct prices per chain show how much is shared across stores: KAM
1,949,886 daily rows → 4,498 prices, Kipper 2,027,081 → 3,319, Stokomak
1,091,278 → 8,042, Dim 341,883 → 9,138.

## Expected growth

Measured on parsed days at most 2 days apart (2–8 pairs per chain), the
share of a day's rows that start a new store span: Kipper 0.75%, Stokomak
0.9%, KAM 2.4%, Vero 2.8%, Ramstore 3.9%, Zito 24%, Dim 31%, Zurmarket 37%;
~8% weighted over the ~2.56M rows of an MK day (chains without close days
assumed 5%). About 45% of Zito's, Dim's and Zurmarket's new spans come from
a listing missing from one file and coming back (the span rule above).

| | Old layout | Final layout |
|---|---|---|
| Bytes per row (indexes included) | ~526 per daily row | ~80 per store span, new prices rare |
| Per parsed day | ~1.35 GB | ~16–20 MB |
| Per year | ~490 GB | ~6–7 GB |
| Full archive (~560 days) | ~750 GB, ~1.4B rows | ~10 GB |

Re-measure after a week of daily parsing; promotions move these rates.
Not built, only if growth demands it: store groups (one span for a set of
stores with identical prices).

## Writing a day (parse.py, step 6)

For each store file of day D: upsert `raw_products`, insert `store_days`,
insert the day's distinct prices (`on conflict do nothing`), then per
listing at the store:

- the store has a span of the same price ending on the store's previous
  parsed day → set `last_seen = D`;
- otherwise insert a span `[D, D]`.

That is the logic `bench_price_storage.py`'s write test runs. Days are
parsed in date order per chain; a day parsed out of order (re-parse, late
backfill) has to split or merge spans around it. Tests first: price change,
listing missing for a day, a store's first day, a new store, out-of-order
day, re-parse of the same day.

## Writing

`price_store.write_chain_day(conn, chain_id, day, rows, parsed_store_ids)`
writes one chain's parsed day (`parse.py` calls it once per chain and day).
It upserts `raw_products` (first/last seen; description and codes from the
latest day; the silver link by `(chain, raw_string)`, never cleared), adds
new `prices`, records `store_days` for every store file read (an empty file
too), then per store:

- day after the store's last parsed day (daily): extend the spans of
  unchanged prices that ended on the previous parsed day, open `[D, D]` for
  the rest;
- re-parse or out-of-order day (backfill): expand the spans around D back
  into days, replace D's rows and rebuild the runs, so the result equals
  parsing every day in order (`tests/test_price_store.py` checks random
  histories in any order).

One call replaces the whole day for the stores it's given: a store's rows
must come in one call.

## Reading

| Reader | Before | Now |
|---|---|---|
| receipts (date-price match) | latest row ≤ purchase date at the store | the store's span covering the date |
| watchlist, catalog admin, quality review | `distinct on ... order by observed_on desc` | span with the latest `last_seen` |
| silver/gold scripts, quality checks (p28–p32, g26), splits | `price_observations` by `(chain, raw_string)` | `raw_products` + `prices` + `price_stores` |
| product pages, personal inflation (planned) | daily rows | spans expanded with `store_days` |

`price_observations_v` expands the spans back into daily rows in the old
shape, so readers can move one at a time.

## Migration

1. Done: snapshot `data/db-snapshots/smetka-20261101T123437Z.dump` and the
   baseline benchmark.
2. Done: `services/api/drizzle/0046_price_spans.sql`, mirrored in `schema.ts`.
3. Done: `services/ingest/migrate_price_spans.py` fills the tables per
   chain: listings, store-days, distinct prices, then store spans (gaps and
   islands with window functions). About 20 minutes for all chains (Kipper
   alone 17: a slow join plan in this one-off backfill, not in daily writes).
4. Done: every chain verified. The view returns exactly the rows of
   `price_observations` (`except all` both ways), with no missing or extra
   rows and no silver link differences. `--verify-only` still compares; a
   fill or `--sync-silver` now needs `--overwrite-from-old`, since it would
   replace newer prices and links with the frozen table's.
5. Done: `bench_price_storage.py --layout old|new` (Results above).
6. Done: writers (`parse.py` via `price_store.write_chain_day`,
   `new_listings.py`, silver/staging linking on `raw_products`) and readers
   (API services, `quality_checks.py`, ingest scripts, tests). Checked live:
   receipt date-price matches and latest prices agree with the old table,
   and the price quality checks give the nightly report's counts.
   `packages/shared-types` gets the new tables' types with the first route
   that reads them.
7. **Due on or after 2026-11-10** (a week of daily runs on the new tables):
   `uv run check_price_store.py --days 7` in `services/ingest`, after that
   day's ingest has finished. If every check passes, snapshot (keep that
   dump: the last one with the old table) and drop `price_observations`
   in a small PR. Nothing reads it since 2026-11-03; the snapshot and
   `data/archive` stay the way back. The raw archive is the source of
   truth, so both layouts can be rebuilt from it.

## Open questions

- RS and HR tables (`rs_price_observations` 9.2M rows,
  `hr_price_observations` 3.2M) have the same shape and could follow.
- `description` and `barcode` can change from day to day for a listing (KAM
  reformats names); keeping the latest on `raw_products` loses that history.
  Keep a small change table if it turns out to matter.
- Don't run `pnpm db:push` against a database without migration 0046
  applied by hand first: `drizzle-kit` would create these tables without
  the view.
