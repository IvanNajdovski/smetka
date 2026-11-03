#!/usr/bin/env bash
# Export a small catalog fixture for cloud sessions and CI (added 2026-10-01).
# Only three tables, plus one derived table, as gzipped CSV:
#   silver_products, gold_products, silver_products_gold_product
#   raw_entries: one row per (chain, raw_string) from raw_products and its
#     prices, with no store and no date. The price is the median across stores on
#     the latest day that string was seen.
# No brands, categories, stores, users or receipts. Load it with
# data/db-fixture/README.md's instructions.
# Usage: scripts/db-fixture.sh [out_dir]   (default data/db-fixture)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/data/db-fixture}"
mkdir -p "$OUT"
cd "$ROOT"

psql_copy() {
  docker compose exec -T postgres psql -U smetka -d smetka -v ON_ERROR_STOP=1 -q \
    -c "\\copy ($1) to stdout with (format csv, header true)" | gzip -9 > "$OUT/$2.csv.gz"
  echo "$2: $(($(zcat "$OUT/$2.csv.gz" | wc -l) - 1)) rows, $(du -h "$OUT/$2.csv.gz" | cut -f1)"
}

psql_copy "select * from silver_products order by id" silver_products
psql_copy "select * from gold_products order by id" gold_products
psql_copy "select * from silver_products_gold_product order by 1, 2" silver_products_gold_product
psql_copy "
  select c.slug as chain_slug, r.raw_string,
         r.description,
         r.silver_product_id::text as silver_product_id,
         percentile_cont(0.5) within group (order by pp.price)::numeric(10,2) as price,
         percentile_cont(0.5) within group (order by coalesce(pp.regular_price, pp.price))::numeric(10,2) as regular_price,
         percentile_cont(0.5) within group (order by pp.unit_price)::numeric(10,2) as unit_price,
         bool_or(pp.is_promo) as is_promo
  from raw_products r
  join chains c on c.id = r.chain_id
  join prices pp on pp.raw_product_id = r.id
  join price_stores ps on ps.price_id = pp.id and ps.last_seen = r.last_seen
  group by 1, 2, 3, 4
  order by 1, 2" raw_entries

git -C "$ROOT" rev-parse --short HEAD > "$OUT/SOURCE_COMMIT"
date -u +%Y-%m-%dT%H:%M:%SZ > "$OUT/EXPORTED_AT"
