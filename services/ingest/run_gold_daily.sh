#!/usr/bin/env bash
# Daily gold pipeline without a Claude session. Run from
# services/api's scheduler at 09:07, after Gemini's free quota resets at 09:00:
#   1. sync: match unmatched silver rows into gold. It stops itself on quota
#      429s and never blind-creates after an abort.
#   2. multi-chain-merge (gold products whose chain sets don't overlap,
#      single-chain ones included, branded and unbranded), only when sync
#      finished all its requests. cross-chain-merge isn't run: since
#      2026-10-09 multi-chain covers everything it did, with more evidence.
#   3. Deterministic cleanups: split variants, then split bad groups (both
#      skip anything a person approved), then sync gold brands from members,
#      then give new gold products an English name from their silver members.
#   4. Read-only quality report (quality_checks.py -> data/logs/quality_<date>.md).
#   5. Snapshot and keep the last 3.
# Everything is logged to data/logs/gold_daily_<date>.log.
set -uo pipefail

export PATH="$HOME/.local/bin:$HOME/snap/code/current/.local/bin:$HOME/.nvm/versions/node/v22.17.1/bin:/usr/local/bin:/usr/bin:/bin"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LOG="$ROOT/data/logs/gold_daily_$(date +%Y%m%d).log"
mkdir -p "$ROOT/data/logs"
cd "$ROOT/services/ingest" || exit 1

{
  echo "=== gold daily $(date -Is)"
  uv run python build_gold_products.py sync --provider gemini
  SYNC_LOG_TAIL="$(tail -n 5 "$LOG")"
  if ! grep -q "aborting rest of the run" <<<"$SYNC_LOG_TAIL"; then
    echo "=== multi-chain-merge $(date -Is)"
    uv run python build_gold_products.py multi-chain-merge --provider gemini
  else
    echo "=== sync aborted on quota — skipping multi-chain-merge today"
  fi

  echo "=== cleanup $(date -Is)"
  PYTHONPATH=. uv run python split_gold_variants.py --apply
  PYTHONPATH=. uv run python split_bad_gold_groups.py --apply
  docker compose -f "$ROOT/docker-compose.yml" exec -T postgres psql -U smetka -d smetka -c "
    select set_config('smetka.actor_id','9df8c26c-fcb8-4988-b061-c797610e0a92',false);
    update gold_products gp set brand_id = x.b from (
      select l.gold_product_id g, min(s.brand_id::text)::uuid b
      from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
      group by 1 having count(distinct s.brand_id) = 1) x
    where gp.id = x.g and gp.brand_id is distinct from x.b;"
  # after the brand sync: the English name puts the gold brand first
  uv run python build_gold_products.py fill-english

  echo "=== counts $(date -Is)"
  docker compose -f "$ROOT/docker-compose.yml" exec -T postgres psql -U smetka -d smetka -At -c "
    select n || ' chains: ' || count(*) from (
      select count(distinct s.chain_id) n from silver_products_gold_product l
      join silver_products s on s.id = l.silver_product_id group by l.gold_product_id) q
    where n >= 2 group by n order by n"

  echo "=== quality checks $(date -Is)"; uv run python quality_checks.py
  echo "=== snapshot $(date -Is)"
  cd "$ROOT" && pnpm db:snapshot
  ls -t "$ROOT"/data/db-snapshots/*.dump | tail -n +4 | while read -r f; do rm -f "$f" "${f%.dump}.info.txt"; done
  echo "=== done $(date -Is)"
} >>"$LOG" 2>&1
