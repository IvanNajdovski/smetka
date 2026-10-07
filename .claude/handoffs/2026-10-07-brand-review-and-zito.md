# Brand review done, Zito silver running — handoff 2026-10-07

## Goal
Get Kipper, Stokomak, Atanasovski (and later Zito) into silver, clean the
brands they created, keep them out of gold until the user has checked them,
and keep the daily gold merges moving.

## Where things are
- Repo / branch: `IvanNajdovski/smetka` / `claude/handoff-2026-10-06` (pushed)
- PR: opened 2026-10-07 from this branch (`gh pr list`)
- Silver answers: branch `silver-input` (data only, never merge)
- Last snapshot: `data/db-snapshots/smetka-20261007T105357Z.dump` (after the brand review)

## Done
- Brand review of the 425 brands from the 2026-10-06 import, decided by the
  user on a review page (https://claude.ai/artifact/WzWHyWHe5nZL3DV7LPVU4T,
  decisions in its `decisions` collection). Applied with
  `brand_fix_ops.py` + SQL, ops in `data/logs/brand_ops_20261007_*.json`:
  15 merges, Lindor detergents (4) -> new `Линдор (детергент)`, Каса Модена
  and Алберто Поиати row moves, Киппер/Атанасовски as store brands,
  Блага/Кафеав/Рефус removed (blocked list), Маркони/Мартенс deleted,
  Лактоза website set, Рефус Регина -> `Регина (маслинки)` (reginaolives.com)
  plus the Spar olive row from the napkin brand Регина. 405 brands left from
  the import. Verified by row queries; quality checks and pytest (238 passed)
  run after; commit `42b1ae1`.
- 41 renamed silver rows via the new `rebuild_silver_names.py --ids`; 9 names
  set by hand (fruit, Лордсон, Regina olives + their 4 gold products).
- Gold daily 2026-10-07: sync 22 rows; cross-chain 259 merges, quota out
  after request 501/1030 (529 left); multi-chain got 1 request in.
- Zito: the user is running the 9 cloud sessions themselves on their credits
  account (prompts given in chat; each pushes `zito/answers_NN.jsonl` every
  ~250 answers and writes `zito/NOTES_NN.md`). ~14,213 names were left.

## Next steps
1. When the Zito sessions are done: check every `zito/answers_NN.jsonl` is
   complete, add `zito` to `GOLD_HOLD_CHAINS`, then `silver_offline.py import`
   + `promote_silver_staging.py` (`silver-for-chain` skill), and review the
   new brands the same way as this one.
2. 24 silver rows with NULL category (stokomak 10, kipper 14).
3. User double-checks the chains; then remove slugs from `GOLD_HOLD_CHAINS`.
4. MK daily archive hasn't run since 2026-10-01 (API scheduler not running).
   Ask before touching other chains; a crontab entry like `run_gold_daily.sh`
   is the fix. KAM Oct 2–5 backfill also open.
5. `rebuild_silver_names.py --stale` wants to rename 24 older unrelated rows,
   several badly ("Водавода Вода вода 1500ml"): review them separately, don't run it blind.

## Decisions (user's, with reasons)
- Never fire cloud routines/sessions from Claude Code: they bill the default
  account's weekly limit. The user runs cloud work themselves on credits.
- New chains stay out of gold until the user checks them.
- Ingest only what the user names.
- "рефус" means sold loose by weight, never a brand.
- Лактоза (Laktoza Kamjan dairy) and Тајна (Vispak spices) are real brands.
- Кузина (Stokomak, 23 rows): left open, the user is checking it.
- Нес Алпин is hiking poles, not Nescafé; left alone.

## Blockers / needs from the user
- Zito answers (user's cloud sessions).
- Кузина decision.
- Whether to restart the MK daily archive and backfill KAM.

## Gotchas found
- After a merge the old name is an alias of the target, so `--stale` misses
  those rows — documented in the `brand-fix-pass` skill (use `--ids`).
- A merge can carry a short alias that is a common word ("АЛПИН" to
  Алпинела, flagged by quality check b13); deleted. Check b13 after merges —
  not yet in a CLAUDE.md.
- `blocked_brand_names.txt` lives in `services/ingest/data/`, not the root `data/`.

## Verify on resume
- `grep -n GOLD_HOLD_CHAINS services/ingest/build_gold_products.py` — kipper, stokomak, atanasovski.
- `git ls-tree -r --name-only origin/silver-input zito/ | grep answers` — more than 03/04/06/08/09 once the Zito sessions push.
- `psql ... -c "select count(*) from brands where created_at::date='2026-10-06'"` — 405.
