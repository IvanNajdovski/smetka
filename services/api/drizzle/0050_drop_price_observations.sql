-- The span tables (0046: raw_products, store_days, prices, price_stores)
-- have been the price store since 2026-11-03; price_observations was frozen
-- at the 2026-11-01 backfill and read by nothing. check_price_store.py
-- passed on 2026-11-06. The last snapshot with it is
-- data/db-snapshots/keep/smetka-20261106T093948Z.dump (11,858,228 rows), and
-- data/archive can rebuild any day. The price_observations_v view reads the
-- span tables and stays.
DROP TABLE IF EXISTS "price_observations";
