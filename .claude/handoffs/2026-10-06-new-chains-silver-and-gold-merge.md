# New chains to silver + gold merge backlog — handoff 2026-10-06

## Goal
Get Kipper, Stokomak, Atanasovski (and later Zito) into silver, keep them out
of gold until the user has checked them, and unstick the daily gold merges.

## Where things are
- Repo / branch: `IvanNajdovski/smetka` / `master` (all code merged: PR #22
  merge-skip fix, `1104e26` gold hold, PR #23 handoff skill); this note is on
  `claude/handoff-2026-10-06`.
- Silver answers: branch `silver-input` (data only, never merge).
- Last snapshot: `data/db-snapshots/smetka-20261006T114622Z.dump` (after the import).

## Done
- Merge passes skip unchanged sections: `build_gold_products.py`
  (`unchecked_sections`, state in gitignored `data/gold_merge_checked/`), PR #22.
  Verified live 2026-10-06: cross-chain 105 merges (vs 11 on 10-05), 924
  requests left; multi-chain 0 (quota gone). Backlog then: cross 1,416 / multi 405 requests.
- Atanasovski ingested into `price_observations`: 207 rows for 2026-10-06
  (chain + 1 store seeded). Archive/parse NOT run for other chains (user said
  Atanasovski only).
- Silver imported and promoted (`silver_offline.py import --apply`,
  `promote_silver_staging.py --apply`): kipper 2,128, stokomak 7,138,
  atanasovski 207 rows; prices linked; 67 ungrounded dropped; snapshot taken.
- Gold hold: `GOLD_HOLD_CHAINS = {kipper, stokomak, atanasovski}` in
  `build_gold_products.py`; `sync` skips them (verified: 22 candidates, none
  from them; tests 238 passed / 10 xfailed on `smetka_qc_test`).

## Next steps
1. Review the 425 new brands the import created (`brand-fix-pass` skill):
   near-duplicates (Бон Вив/Бон Вивант, Бонавита vs Бонвита), store brands
   Киппер/Атанасовски -> `private_label_chain_id`, likely generic words
   (Лактоза, Тајна, Голден), Линдор detergent vs Lindt Линдор.
2. 24 silver rows with NULL category in these chains.
3. User double-checks the chains; only then remove slugs from `GOLD_HOLD_CHAINS`.
4. Zito: 3,160 partial answers on `silver-input` (zito/answers_03,04,06,08,09);
   the rest (~14k names) needs a decision on how to run it (see Decisions).
5. MK daily archive hasn't run since 2026-10-01 (runs only from the API
   scheduler, API not running); Sep 30 parsed only for KAM. Ask the user before
   touching other chains; a crontab entry like `run_gold_daily.sh` is the fix.

## Decisions (user's, with reasons)
- Never fire cloud routines/sessions on the default account (they bill the
  weekly plan limit, not credits). An ambiguous reply is not approval.
- New chains stay out of gold until the user checks them.
- Ingest only what the user names (stopped full daily run, KAM backfill and
  backlog parse when asked for Atanasovski only).
- Don't commit `data/gold_merge_checked/` (local run state, gitignored).

## Blockers / needs from the user
- How to run Zito silver (cloud on credits vs local Gemini, which competes
  with the 09:07 gold quota).
- Whether to restart the MK daily archive (cron) and backfill KAM Oct 2–5.

## Gotchas found
- Cloud routines can be fired but not stopped from Claude Code; the user must stop them in claude.ai — not documented in a CLAUDE.md.
- `silver_offline.py import --apply` creates new brands in the real `brands`
  table (staging only holds rows/aliases) — documented in `services/ingest/CLAUDE.md` "Silver".

## Verify on resume
- `grep -n GOLD_HOLD_CHAINS services/ingest/build_gold_products.py` — the 3 slugs.
- `grep -E "aborting|group\(s\) merged" data/logs/gold_daily_$(date +%Y%m%d).log` — cross-chain merges > 0.
- `psql ... -c "select c.slug,count(*) from silver_products s join chains c on c.id=s.chain_id where c.slug in ('kipper','stokomak','atanasovski') group by 1"` — 2128 / 7138 / 207.
