---
name: data-snapshot
description: Confirm a costly data run actually landed in Postgres and snapshot it. Use right after any ingest, parse, silver/gold matching, backfill or bulk fix, before starting anything else.
---

# Confirm and snapshot

A clean exit code is not proof the data landed. After every costly run:

1. **Confirm** with the counts that run should have changed, e.g.
   ```
   docker compose exec -T postgres psql -U smetka -d smetka -At -c "
     select 'prices', count(*) from prices
     union all select 'price_stores', count(*) from price_stores
     union all select 'silver_products', count(*) from silver_products
     union all select 'silver_products_staging', count(*) from silver_products_staging
     union all select 'gold_products', count(*) from gold_products"
   ```
   Narrow it to the chain or day you touched (join `stores`/`chains`) and
   compare with what you expected. Investigate before going on if it's off.
2. **Snapshot** from the repo root: `pnpm db:snapshot`. It writes
   `data/db-snapshots/smetka-<UTC>.dump` plus an `.info.txt` with row counts.
3. **Keep the last 3** (same as `run_gold_daily.sh`), deleting each older
   dump with its `.info.txt`:
   ```
   ls -t data/db-snapshots/*.dump | tail -n +4 | while read -r f; do rm -f "$f" "${f%.dump}.info.txt"; done
   ```
4. Report the before/after counts and the snapshot file name in one line.

Not needed for schema migrations or ordinary app work. Restoring
(`pnpm db:restore -- <file>`) drops everything first: ask before running it.
