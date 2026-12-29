#!/usr/bin/env bash
# Nightly silver + gold pipeline without a Claude session. Run from
# services/api's worker at 00:30 for the day before (SMETKA_DAY, default
# today): the daytime imports only archive and parse (--no-silver), so new
# listings get silver here first (new_listings.py), then gold.
# It holds data/logs/gold.lock for the whole run, so a per-chain sync never
# writes gold beside it (that sync skips while the lock is held).
#   0. silver for the day's new listings (new_listings.py SMETKA_DAY).
#   1. sync: match unmatched silver rows into gold (what the per-chain syncs
#      left: skipped, quota, held chains). It stops itself on quota
#      429s and never blind-creates after an abort.
#   2. multi-chain-merge (gold products whose chain sets don't overlap,
#      single-chain ones included, branded and unbranded), only when sync
#      finished all its requests. cross-chain-merge isn't run: since
#      2026-10-09 multi-chain covers everything it did, with more evidence.
#   3. Deterministic cleanups: split variants, then split bad groups (both
#      skip anything a person approved), then sync gold brands from members,
#      then give new gold products an English name from their silver members.
#   4. Flag gold sizes that disagree with the name (flag_gold_sizes.py ->
#      gold_size_reviews, the /admin/to-review Sizes tab), then, after the
#      day's prices, possible wrong matches and duplicates
#      (audit_gold_findings.py -> gold_audit_findings) and the read-only
#      quality report (quality_checks.py -> data/logs/quality_<date>.md).
#   5. Snapshot and keep the last 3.
#   6. Pack archive days older than a week (pack_archive.py), after the lock is released.
# Everything is logged to data/logs/gold_daily_<date>.log. Under the
# scheduler (SMETKA_RUN_ID set) run_log.py also records each step and the
# run's counts in gold_runs, for the admin Runs page.
set -uo pipefail

export PATH="$HOME/.local/bin:$HOME/snap/code/current/.local/bin:$HOME/.nvm/versions/node/v22.17.1/bin:/usr/local/bin:/usr/bin:/bin"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# SMETKA_DB_DIRECT=1 (the NAS worker container): psql straight to
# $DATABASE_URL; otherwise the root docker-compose.yml's postgres
db_psql() {
  if [[ -n "${SMETKA_DB_DIRECT:-}" ]]; then psql "$DATABASE_URL" "$@"; else docker compose -f "$ROOT/docker-compose.yml" exec -T postgres psql -U smetka -d smetka "$@"; fi
}
# the price day this run is for: the worker passes yesterday after midnight
DAY="${SMETKA_DAY:-$(date +%F)}"
LOG="$ROOT/data/logs/gold_daily_${DAY//-/}.log"
mkdir -p "$ROOT/data/logs"
cd "$ROOT/services/ingest" || exit 1
# wait for a per-chain sync that is writing gold right now (minutes)
exec 9>"$ROOT/data/logs/gold.lock"
flock 9

{
  echo "=== gold daily for $DAY $(date -Is)"
  echo "=== silver for new listings $(date -Is)"
  uv run python new_listings.py "$DAY" || echo "silver step failed (gold goes on with what has silver)"
  uv run python run_log.py gold-step sync
  uv run python build_gold_products.py sync --provider gemini
  SYNC_LOG_TAIL="$(tail -n 5 "$LOG")"
  SYNC_ABORTED=""
  if ! grep -q "aborting rest of the run" <<<"$SYNC_LOG_TAIL"; then
    echo "=== multi-chain-merge $(date -Is)"
    uv run python run_log.py gold-step multi-chain-merge
    # busy or spent model -> the next one (llm_match.GEMINI_FALLBACKS); merge only:
    # silver keeps gemini-3.5-flash-lite for the 11:00 import, which runs before this;
    # gemini-3.1-flash-lite-preview shares 3.1-flash-lite's quota (2026-11-20), so it is no fallback
    LLM_MATCH_GEMINI_FALLBACKS="gemini-3.5-flash-lite" \
      uv run python build_gold_products.py multi-chain-merge --provider gemini
  else
    echo "=== sync aborted on quota — skipping multi-chain-merge today"
    SYNC_ABORTED="--sync-aborted"
  fi

  echo "=== cleanup $(date -Is)"
  uv run python run_log.py gold-step cleanup
  PYTHONPATH=. uv run python split_gold_variants.py --apply
  PYTHONPATH=. uv run python split_bad_gold_groups.py --apply
  db_psql -c "
    select set_config('smetka.actor_id','9df8c26c-fcb8-4988-b061-c797610e0a92',false);
    update gold_products gp set brand_id = x.b from (
      select l.gold_product_id g, min(s.brand_id::text)::uuid b
      from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
      group by 1 having count(distinct s.brand_id) = 1) x
    where gp.id = x.g and gp.brand_id is distinct from x.b;"
  # after the brand sync: the English name puts the gold brand first
  uv run python build_gold_products.py fill-english
  # the stored size into names that leave it out, spirits' ages one way
  echo "=== name sizes $(date -Is)"
  uv run python fix_name_sizes.py --apply

  echo "=== counts $(date -Is)"
  db_psql -At -c "
    select n || ' chains: ' || count(*) from (
      select count(distinct s.chain_id) n from silver_products_gold_product l
      join silver_products s on s.id = l.silver_product_id group by l.gold_product_id) q
    where n >= 2 group by n order by n"

  # bonus packs' free part and set kinds (silver from the parser, gold from its members)
  echo "=== bonus values $(date -Is)"
  uv run python bonus_values.py --apply
  uv run python set_values.py --apply

  echo "=== sold by weight $(date -Is)"
  uv run python sold_by_weight.py --apply || echo "sold by weight failed (non-fatal)"

  # sizes a gold name and its size columns disagree on, for /admin/to-review
  echo "=== size flags $(date -Is)"
  uv run python flag_gold_sizes.py --apply

  # new gold products wait as 'pending' until complete, with an image
  echo "=== release gold $(date -Is)"
  uv run python release_gold.py --apply

  # photos for new imageless gold from the chains' web shops (KAM, Ramstore),
  # queued on /admin/to-review > Images; never applied without a person
  echo "=== chain-site image suggestions $(date -Is)"
  uv run python chain_site_images.py --since-days 7 --limit 150 || echo "chain-site images failed (non-fatal)"

  # the web home page: per chain/department stats on released gold, and each chain's current flyer
  echo "=== chain stats + flyers $(date -Is)"
  uv run python chain_stats.py --day "$DAY"
  # each product's prices over time, behind "lowest in 3 months"
  uv run python price_history.py || echo "price history failed (non-fatal)"
  uv run python fetch_flyers.py

  # possible wrong matches and duplicates for a person (reads the prices above)
  echo "=== audit findings $(date -Is)"; uv run python run_log.py gold-step audit-findings
  uv run python audit_gold_findings.py --day "$DAY" --apply || echo "audit findings failed (non-fatal)"

  echo "=== quality checks $(date -Is)"; uv run python run_log.py gold-step quality-checks
  uv run python quality_checks.py --date "$DAY"
  echo "=== snapshot $(date -Is)"
  uv run python run_log.py gold-step snapshot
  cd "$ROOT" && bash scripts/db-snapshot.sh "daily gold run $DAY"
  ls -t "$ROOT"/data/db-snapshots/*.dump | tail -n +4 | while read -r f; do rm -f "$f" "${f%.dump}.info.txt"; done
  # an encrypted copy off the NAS (private R2 bucket); a failure never stops the run
  echo "=== off-site backup $(date -Is)"
  cd "$ROOT/services/ingest" && { uv run python offsite_backup.py || echo "off-site backup FAILED (non-fatal)"; }
  cd "$ROOT/services/ingest" && uv run python run_log.py gold-finish $SYNC_ABORTED
  # archive days older than a week into small packs (raw files are kept: --remove-raw is by hand)
  flock -u 9  # gold is done, a per-chain sync may write again
  echo "=== pack archive $(date -Is)"
  nice -n 19 uv run python pack_archive.py --minutes 45 || echo "pack archive failed (non-fatal)"
  echo "=== done $(date -Is)"
} >>"$LOG" 2>&1
