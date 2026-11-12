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
2. **Snapshot** from the repo root: `pnpm db:snapshot -- "<what just ran>"`.
   It writes `data/db-snapshots/smetka-<UTC>.dump` plus an `.info.txt`
   with the description and row counts.
3. **Keep the last 3** rolling dumps (same as `run_gold_daily.sh`), deleting
   each older dump with its `.info.txt`. The glob is the top folder only,
   so it never reaches `data/db-milestones/`:
   ```
   ls -t data/db-snapshots/*.dump | tail -n +4 | while read -r f; do rm -f "$f" "${f%.dump}.info.txt"; done
   ```
4. Report the before/after counts and the snapshot file name in one line.

## Milestones: kept snapshots

At a milestone, take a **kept** snapshot instead (user rule):
`pnpm db:snapshot -- --keep "<milestone, with the counts>"`. It goes to
`data/db-milestones/`, which nothing prunes. **Never delete a kept
snapshot unless the user explicitly says to**, not even to free disk space
(ask instead). Milestones:

- a new chain promoted from staging to silver;
- a chain released from `GOLD_HOLD_CHAINS` into gold;
- just before a bulk change that is hard to undo (a brand or category
  restructure, a mass merge or split, a schema change that rewrites data);
- anything the user calls important.

Write the description so it reads on its own a month later: chain, step,
row counts ("Viola promoted to silver: 9,151 rows, 979 prescription").

Not needed for schema migrations or ordinary app work. Restoring
(`pnpm db:restore -- <file>`) drops everything first: ask before running it.
