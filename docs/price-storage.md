# Price storage: raw products, stores and price spans

Status (2026-11-01): steps 1–5 of the migration below are done. The new
tables exist (migration 0046) and are filled from `price_observations` for
all 15 chains, verified row for row. Every writer and reader still uses
`price_observations`; step 6 moves them. Replaces `price_observations`
before price imports restart and the archive (from 2025-04-18) is parsed in
full.

## Results

Same data (11,858,228 daily rows), same sampled products and stores, warm
cache, median of 7 runs (`data/logs/price_storage_old_20261101T123152Z.md`,
`data/logs/price_storage_new_20261101T124909Z.md`):

| | Old: `price_observations` | New: `raw_products` + `store_days` + `prices` |
|---|---|---|
| Rows | 11,858,228 | 205,784 listings + 3,711 store-days + 3,829,320 spans (32%) |
| Size (incl. indexes) | 6,243 MB (2,711 + 3,531 indexes) | 1,353 MB (97 + 0.4 + 1,256), **4.6× smaller** |
| Receipt match | 1.68 ms | 0.79 ms |
| Watchlist, one gold product | 0.49 ms | 0.63 ms |
| Latest price, page of 50 | 5.96 ms | 16.0 ms (the join through `raw_products`; an extra index didn't help) |
| Product price history | 0.65 ms | 1.04 ms |
| Chain daily average | 577 ms | 137 ms, **4.2× faster** |
| Write one chain-day (148,520 rows) | 30.9 s | 11.7 s (134,818 spans extended, 13,702 new), **2.6× faster** |

Spans per daily row by chain: KAM 11.8%, Kipper 21.3%, Stokomak 26.3%, Vero
29.4%, Ramstore 30.0%, Zegin 38.8%, Zito 47.0%, Dim 50.0%, Zurmarket 54.2%;
Spar (94%), Montenegro, dm, Eurofarm and Atanasovski have only 1–3 parsed
days, so nothing repeats yet. The ratio falls with every parsed day: the old
layout grows by ~2M rows per day, the new one by the price changes only.

## Expected growth

Measured on parsed days at most 2 days apart (2–8 pairs per chain), the
share of a day's rows that start a new span: Kipper 0.75%, Stokomak 0.9%,
KAM 2.4%, Vero 2.8%, Ramstore 3.9%, Zito 24%, Dim 31%, Zurmarket 37%;
~8% weighted over the ~2.56M rows of an MK day (chains without close days
assumed 5%). With ~526 bytes per old row and ~328 per span (indexes
included):

| | Old layout | Spans |
|---|---|---|
| Per parsed day | ~1.35 GB | ~65 MB |
| Per year | ~490 GB | ~24 GB |
| Full archive (~560 days) | ~750 GB, ~1.4B rows | ~37 GB, ~110M spans |

About 45% of Zito's, Dim's and Zurmarket's new spans repeat the previous
span's values: the listing was missing from one store file and came back.
Two refinements, not built:

1. **Bridge absences**: continue a span when a listing returns with the
   same values, and treat the missing days as unknown. ~5.5% per day,
   ~45 MB/day, ~17 GB/year. **Not doing it (user decision, 2026-11-01)**:
   a listing missing from a store's file gets no row, and when it comes
   back a new span starts, so `prices` alone says exactly when it was
   listed. ~7 GB/year more is acceptable for that.
2. **Store groups**: chains mostly price nationally (only ~7% of a day's
   rows differ across stores), so one span could cover a group of stores
   with identical prices, cutting growth another 5–10×. More complex (a
   store that differs splits off its group); only if growth demands it.

Re-measure after a week of daily parsing; promotions move these rates.

## Why

`price_observations` keeps one row per `(store, raw_string, day)`, with the
listing's text, description, barcode and promo fields copied into every row.
Measured on 2026-11-01 (`bench_price_storage.py --layout old`, report in
`data/logs/price_storage_old_20261101T123152Z.md`):

| | |
|---|---|
| Rows | 11,858,228, covering only 1–13 parsed days per chain |
| Size | 2.7 GB table + 3.5 GB indexes = 6.2 GB of the 14.1 GB database |
| Largest indexes | `(store_id, raw_string, observed_on)` unique 1.6 GB, `raw_string` trigram 1.2 GB |
| Write one chain-day | 148,520 rows (Spar, 2026-10-11) in 31 s |

Most rows repeat another row:

- **Across stores**: only ~7% of rows are a distinct `(chain, listing, day,
  price)`; most chains price nationally (Kipper 0.8%, KAM 2.4%, Stokomak 3.3%,
  Vero 21%).
- **Across days**: even over a handful of days only 11–40% of a store's rows
  differ from its previous day; over months most prices hold for weeks.

At ~2M rows per parsed day, the full archive (~560 days) would be about a
billion rows in the current layout.

## The new layout

```
raw_products   one row per (chain, raw_string): what the chain lists
stores         unchanged (one row per chain store, seeded daily)
store_days     one row per (store, day) whose price list was parsed
prices         one row per unchanged price period of a listing at a store
```

**`raw_products`**: `id`, `chain_id`, `raw_string` (unique together),
`description`, `barcode`, `chain_sku` (latest seen), `silver_product_id`,
`first_seen`, `last_seen`. The trigram index on `raw_string` moves here
(205,784 listings instead of 11.9M rows). The silver link is set once per listing
instead of on every price row; quality check p31 ("waiting for silver")
becomes `raw_products where silver_product_id is null`.

**`store_days`**: `(store_id, day)`, written by the parser for every store
file it reads, even an empty one. It is what tells "price unchanged" from
"not archived that day" (the September gap, a store missing from a
manifest), and "not listed" from "not seen" (KAM lists only in-stock items).

**`prices`**: `id bigint`, `raw_product_id`, `store_id`, `chain_id`
(denormalized for filtering and later partitioning), `price`, `unit_price`,
`regular_price`, `discount_pct`, `is_promo`, `promo_start`, `promo_end`,
`in_stock`, `first_seen`, `last_seen` (dates). Unique
`(raw_product_id, store_id, first_seen)`; indexes `(store_id, raw_product_id,
last_seen)` and `(raw_product_id, first_seen)`.

A span means: the listing was seen at this store, with exactly these values,
on every parsed `store_days` day from `first_seen` to `last_seen`. The price
on day D is the span with `first_seen <= D <= last_seen`.

## Writing a day (parse.py)

For each store file of day D: upsert `raw_products`, insert `store_days`,
then per listing:

- previous span ends on the store's previous parsed day and has the same
  values → set `last_seen = D`;
- otherwise insert a new span `[D, D]`.

A listing missing from the file simply isn't extended, and a missing day
leaves every span ending before it. Days are parsed in date order per chain.
A day parsed out of order (re-parse, late backfill) splits the span that
covers it, or merges with the neighbouring spans when the values match;
these cases get table-driven tests before anything else.

## Reading

| Reader | Today | New |
|---|---|---|
| receipts (date-price match) | latest row ≤ purchase date at the store | span covering the date |
| watchlist, catalog admin, quality review | `distinct on ... order by observed_on desc` | span with the latest `last_seen` |
| silver/gold scripts, quality checks (p28–p32, g26), splits | `price_observations` by `(chain, raw_string)` | `raw_products` + `prices` |
| product pages, personal inflation (planned) | daily rows | spans expanded with `store_days` |

During the switch a view `price_observations_v` expands spans back into daily
rows (`prices` join `store_days`), so readers can move one at a time.

## Migration

1. Done: snapshot `data/db-snapshots/smetka-20261101T123437Z.dump`
   and the baseline benchmark.
2. Done: `services/api/drizzle/0046_price_spans.sql` (`raw_products`,
   `store_days`, `prices`, the `price_observations_v` view), mirrored in
   `schema.ts`.
3. Done: `services/ingest/migrate_price_spans.py` fills them per chain:
   distinct listings → `raw_products`, distinct `(store, day)` →
   `store_days`, runs of equal values on consecutive parsed days →
   `prices` (gaps and islands with window functions). About 10 minutes for all
   chains.
4. Done: every chain verified. The view returns exactly the rows of
   `price_observations` (`except all` both ways), with no missing or extra
   rows and no silver link differences. Re-run with `--verify-only`.
   Until step 6, new silver links go to `price_observations` only: run
   `migrate_price_spans.py --sync-silver` after a silver build, or the
   whole migration again after new prices are parsed.
5. Done: `bench_price_storage.py --layout new` (Results above). Its
   write test is the span-writing logic `parse.py` will use.
6. Move writers (`parse.py`, `new_listings.py`, silver/staging linking) and
   readers (API services, `quality_checks.py`, ingest scripts, tests).
7. Drop `price_observations` once nothing reads it; the snapshot and
   `data/archive` stay the way back. The raw archive is the source of
   truth, so both layouts can be rebuilt from it.

## Open questions

- RS and HR tables (`rs_price_observations` 9.2M rows,
  `hr_price_observations`) have the same shape and could follow later.
- `description` and `barcode` can change from day to day for a listing (KAM
  reformats names); keeping the latest on `raw_products` loses the history.
  Keep a small change table if it turns out to matter.
- Partitioning `prices` by chain: only if the new benchmark asks for it.
