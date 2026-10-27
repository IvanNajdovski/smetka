# Gold merge review after the Montenegro release — handoff 2026-10-27

## Goal
Montenegro is in gold (released 2026-10-26). The user resumed the Gemini
multi-chain merge, then asked to review its 1,446 merges, split the wrong
ones and add guard rules so the same mistakes aren't repeated.

## Where things are
- Repo / branch: `smetka` / `claude/montenegro-brand-cleanup` (pushed: yes)
- PR: https://github.com/IvanNajdovski/smetka/pull/43 — open; CI was green
  (node + python) on the last run before `71eeaf7`; check the run for it
- Last commit: `71eeaf7 variant_guard: rules from the 2026-10-27 merge review`
- PR #42 (same branch, earlier work) is merged.

## Done
- Montenegro released to gold: `4ec74d2` (`GOLD_HOLD_CHAINS` is now
  dim, zurmarket, dm_mk, zegin).
- Split rule test: `141ce94` (`tests/test_split_bad_gold_groups.py`).
- variant_guard rules from user-reported merges: `d245d78` … `a89f1f7`
  (cheese types, Čoko Mališani, STR8 lines, Chupa Chups, polenta/tarana,
  урда).
- Pepper relishes merged into one subcategory "Ајвар, лутеница и пинџур":
  `60a9b50`, plan in `services/ingest/category_cleanup/plan_2026_10_27_relish.py`.
- 2026-10-27 merge review: all 728 flagged merges of
  `data/logs/multi_chain_merge_20261027T124433Z.json` read; 104 wrong
  members split in the DB, each with a rejected `gold_merge_candidates` row
  (reasoning starts "review of 2026-10-27 merges"). Verified: 104 rows.
- Guard rules for those patterns: `71eeaf7`. Replayed over all 13,521
  multi-chain gold products: 11 more would split, all real wrong merges.
  `uv run pytest -q` in services/ingest: 603 passed, 10 xfailed.
- Snapshot `smetka-20261027T132326Z` was taken BEFORE the 104 splits.

## Next steps
1. Ask the user whether to snapshot now (splits are after the last one).
2. After the next 09:07 `run_gold_daily.sh`, check that the 11 extra
   splits happened and read the new merges (gold-daily-check skill).
3. Unsure merges left alone (ask the user): Veet плава vs цветен; Mach3 vs
   Mach3 charcoal; Pelinkovac горки 0.1 L; Pionir Слатко vs Медено срце;
   Milka Choco Mousse vs Dessert; Fruktal двоен Ц vs Pingo; KAM Emsal wood
   floor in laminate group; Varta lines; Ramstore Shake forest fruit in
   Berry Blue.
4. Open list: 62 Montenegro listings without category (c07); 164
   cross-department pairs (g32); c06/c03 cleanup; ~4,500 new
   Vero/Ramstore/Stokomak/Zito/Kipper listings to silver; Zegin and dm
   silver; Dim/Zurmarket release review.

## Decisions (user's, with reasons)
- Different variants (flavour, scent, fat %, line) are separate gold
  products; same-chain duplicate listings still merge.
- Archive-only daily price runs start only once all silver chains plus dm
  and Zegin are in gold.
- "Оригинал" and "млечно" are NOT variant words (they split plain
  products); recorded in the `71eeaf7` message.

## Blockers / needs from the user
- Apply the 12-row category table from the review of the user's admin
  edits? Were the Napol Europa and women's deodorant reverts intended?
- Fold "Натур Премиум Штаерско" (has a website) into Натур Премиум?
  Needs explicit OK (brand merge URL rule).

## Gotchas found
- The split script used was session scratch (not in the repo): move a
  link, insert a rejected candidate + two members, then
  `recompute_gold_attributes` and `fill_gold_english`. Rejected pairs are
  documented in services/ingest/CLAUDE.md ("Rejected pairs").
- Review lists truncate long raw strings; match full `raw_string` before
  splitting.

## Verify on resume
- `git log --oneline -1` — expected `71eeaf7` or later
- `psql $DATABASE_URL -Atc "select count(*) from gold_merge_candidates where reasoning like 'review of 2026-10-27 merges%'"` — expected 104
