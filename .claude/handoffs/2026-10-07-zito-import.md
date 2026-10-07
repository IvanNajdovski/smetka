# Zito silver import (half promoted) — handoff 2026-10-07

## Goal
Import all Zito silver answers (17,373 names, branch `silver-input`) into
silver, held out of gold, then run a brand review like the Kipper/Stokomak one.

## Where things are
- Repo / branch: `IvanNajdovski/smetka` / `claude/zito-import-2026-10-07` (pushed)
- PR #24 (brand review, `--ids`, Инка block) merged to master 2026-10-07.
- Answers: `silver-input` @ `05132a0`, `zito/answers_01..09.jsonl` all complete
  (06–09 partly answered in a local Claude Code session; `zito/NOTES_NN.md`
  list new brands, judgement calls and junk-brand candidates per batch).
- Last snapshot: `data/db-snapshots/smetka-20261007T115331Z.dump` — taken
  BEFORE the Zito import. No snapshot since.

## Done
- `GOLD_HOLD_CHAINS` now includes `zito` (`services/ingest/build_gold_products.py`,
  this branch). pytest: 238 passed, 10 xfailed.
- `silver_offline.py import --apply` for all 9 files: 17,373 rows in
  `silver_products_staging`, 0 failed; batch 03 had 7 answers with unknown
  brand ids (rows inserted without brand). Log: `data/logs/zito_silver_import_20261007.log`.
  346 new brands created in `brands` (import creates them directly).
- `promote_silver_staging.py --chains zito` dry run: 17,325 grounded, 48 to drop.

## In progress
- `promote_silver_staging.py --chains zito --apply` was STARTED and
  INTERRUPTED by the user after ~30 s: 1,025 rows promoted into
  `silver_products` (created_by_provider `claude-cloud`, 13:46 UTC),
  73,406 price_observations linked. The script deletes staging rows only at
  the end, so those 1,025 are still ALSO in staging (17,373 staging rows).

## Next steps
1. Ask the user why they stopped the promote before continuing.
2. Before re-running: delete the 1,025 staging rows that already exist in
   silver (same chain_id + raw_string), or the re-run will fail them and
   leave them in staging. Then `promote_silver_staging.py --chains zito`
   (dry run), then `--apply`.
3. Confirm counts (~17,325 zito silver rows, staging empty), `pnpm db:snapshot`.
4. Brand review page for the new Zito brands (same flow as 2026-10-07):
   include junk candidates from NOTES_06..09 (Слипи alias "Слип", Тортина
   alias, Мап, Ранер, Решо, Ролер, Соларник, Халог, Инки, Штрафцигер, Сам,
   Шол, Македонски/Македон, Џамбо) and "К. Петковски" vs Карапетковски.
5. Merge this branch so the zito gold hold is on master.

## Decisions (user's, with reasons)
- Never fire cloud runs from Claude Code (bills the default account).
- New chains stay out of gold until the user checks them (now incl. Zito).
- OpenRouter/Groq/Workers AI tested and rejected for silver (quality ~60%
  departments or provider down); Zito 06–09 answered in-session instead.
- "рефус" is never a brand; Лактоза, Тајна are real; Кузина left open.

## Blockers / needs from the user
- Why the promote was interrupted; OK to resume it.
- Кузина decision; restarting the MK daily archive (stopped since 2026-10-01).

## Gotchas found
- The gold cron (`run_gold_daily.sh`, 09:07) runs from the working tree: if
  the checkout lacks the zito hold, `sync` will pull Zito silver into gold.
  Keep this branch checked out (or merged) before 09:07 — not in a CLAUDE.md.
- promote commits per row but clears staging only at the end — not yet documented.

## Verify on resume
- `grep -n GOLD_HOLD_CHAINS services/ingest/build_gold_products.py` — includes zito.
- psql: zito rows in silver_products — 1025 (or ~17,325 if promote finished);
  in silver_products_staging — 17,373.
