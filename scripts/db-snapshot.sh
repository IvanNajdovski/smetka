#!/usr/bin/env bash
# Dumps the local Postgres (services/api's DB) to a timestamped, compressed
# file in the gitignored data/db-snapshots/ directory, plus a human-readable
# .info.txt sidecar (date/time + row counts) so a snapshot is self-describing
# without having to restore it first. See root CLAUDE.md's "Database
# snapshots — write, confirm, back up" section for when to run this.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

OUT_DIR="data/db-snapshots"
mkdir -p "$OUT_DIR"

# filename timestamp: sortable, unambiguous UTC (YYYYMMDDTHHMMSSZ)
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BASENAME="smetka-$TIMESTAMP"
OUT_FILE="$OUT_DIR/$BASENAME.dump"
INFO_FILE="$OUT_DIR/$BASENAME.info.txt"

docker compose exec -T postgres pg_dump -U smetka -Fc smetka > "$OUT_FILE"

{
  echo "snapshot: $BASENAME.dump"
  echo "taken (UTC):   $(date -u +'%Y-%m-%d %H:%M:%S UTC')"
  echo "taken (local): $(date +'%Y-%m-%d %H:%M:%S %Z')"
  echo "size: $(du -h "$OUT_FILE" | cut -f1)"
  echo "git commit: $(git rev-parse --short HEAD 2>/dev/null || echo 'n/a')"
  echo
  echo "row counts:"
  docker compose exec -T postgres psql -U smetka -d smetka -t -A -F' | ' -c "
    select 'chains', count(*) from chains
    union all select 'stores', count(*) from stores
    union all select 'products', count(*) from products
    union all select 'product_aliases', count(*) from product_aliases
    union all select 'categories', count(*) from categories
    union all select 'category_aliases', count(*) from category_aliases
    union all select 'brands', count(*) from brands
    union all select 'catalog_products', count(*) from catalog_products
    union all select 'price_observations', count(*) from price_observations
    union all select 'rs_price_observations', count(*) from rs_price_observations
    union all select 'hr_price_observations', count(*) from hr_price_observations
    union all select 'app_users', count(*) from app_users
    union all select 'receipts', count(*) from receipts
    order by 1;
  " 2>/dev/null | sed 's/^/  /'
} > "$INFO_FILE"

echo "Snapshot written to $OUT_FILE ($(du -h "$OUT_FILE" | cut -f1))"
echo "Info written to $INFO_FILE:"
cat "$INFO_FILE"
