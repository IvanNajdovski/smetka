# Catalog clean-up (names, brands, categories, gold scope) — handoff 2026-10-13

## Goal
Clean the catalog the app shows: Macedonian names missing their product word, junk brands,
miscategorized products, gold English names, and (user rule) no out-of-scope products in gold.

## Where things are
- Repo / branch: `smetka` / `claude/catalog-followups` (this note only; code is on master)
- PR #35 MERGED 2026-10-13 (merge `2e6ace6`), incl. migration `0043_silver_name_review.sql`
  (already applied locally). Local checkout is on master + this note, so the 09:07 cron runs merged code.
- Latest DB snapshot: `data/db-snapshots/smetka-20261013T205809Z.dump` (after all of today's writes)

## Done (all verified by querying the DB; undo logs in data/logs/)
- Silver names: product words inserted chain by chain (42,387), brand-lead repair for "&"/initial/digit
  brands (152 silver + 1 gold, `product_words_leadfix_20261013T161303Z.json`), head-word insert
  (4,216 silver + 170 gold, `head_word_insert_20261013T171803Z.json`), wrong "Пластично Шише" removed
  (1,174 silver + 118 gold, `plastic_label_fix_20261013T170702Z.json`; code fix c3e8b4e).
- Brands: 20 junk brands deleted and blocklisted, 117 rows unbranded, 6 moved to real brands
  (`brand_unbranded_20261013.tsv`, `brand_conflict_fixes_20261013T152724293834Z.json`).
- Atanasovski: 102 own products on the Атанасовски store brand, 5 to Zlatiborac/Бифтек/Сер Топ.
- Categories: user's 118 reviews checked; 16 fixes + 2 gold splits recorded as rejected pairs
  (`category_fix_20261013.tsv`, `gold_manual_split_20261013T171742Z.json`); cross-department
  pairs 35 -> 7 (`cross_department_fix_20261013T182654Z.json`); Nutrino purées -> Бебешка храна,
  drying racks -> Опрема за перење и пеглање; 194 chocolate products refiled by two-model
  agreement (`chocolate_refile_20261013T194221Z.json`, also lists the 202 disagreements).
- Gold: 14,071 out-of-scope products removed, silver kept (`gold_out_of_scope_removed_20261013T201046Z.json`);
  quality check g33 guards it (f811a0b, test run against a scratch DB: 454 passed).
- Gold English: 343 in-scope names filled (`gold_english_llm_20261013T200812Z.json`); 1 left.
- Gold renames: sample of 100 run, 67 applied (`gold_rename_20261013T203519Z.json`).
- Mixed brands split (b02e711, d2c00d7; logs `brand_conflict_fixes_*`, `brand_unbrand_*`): Max food -> Макс
  (прехрана) (rule widened), Aroma fresheners -> Арома Кар, spices/vinegar -> new Арома (храна), Gold canned ->
  new Голд (конзерви), Фреш Фуд; Пикник brand deleted + blocklisted (a product word of 9+ makers).

## In progress
- `services/ingest/rename_gold_missing_words.py` over ~3,500 remaining candidates
  (`data/logs/gold_rename/candidates.json`). Stopped today: Gemini quota exhausted.

## Next steps
1. After the 09:07 gold job: `cd services/ingest && PYTHONPATH=. uv run python rename_gold_missing_words.py all`,
   read `data/logs/gold_rename/plan_all.json` samples, then `... apply ../../data/logs/gold_rename/plan_all.json`, snapshot.
2. Vero "ПИКНИК СЕТ 4 X МЕСЕН НАРЕЗОК 100ГР" sits on Soleta; may be Carnex's (ask the user).
3. Chocolate: re-judge the 202 disagreements when Groq quota is back.
4. Atanasovski: 21 listings with unknown makers ("TRN." cheeses, "DAČ" kulen, Svit, VP, Sec, Mestro).
5. Held chains (Kipper, Stokomak, Atanasovski, Zito) out of gold, 425 new brands to review.
6. Review queues: /admin/to-review Names 765, English names 6,587; 63 flagged gold names (log only).

## Decisions (user's, with reasons)
- Out-of-scope products stay in silver, never in gold.
- Maker stays a separate field (brands.manufacturer_id), not in names; dropping repeated maker words
  from ~460 names: "leave it for now".
- "ПИКНИК" ham belongs to Soleta (the brand), not a "Пикник" line.
- Atanasovski's own unbranded products are the Атанасовски store brand; third-party goods get real brands.
- Price ingest stays paused; never fire cloud routines on the default account.

## Gotchas found
- `pkill -f`/`pgrep -f` match their own shell; kill by PID from `ps`.
- Gemini free quota is shared with the 09:07 job; Groq/Mistral were out today, OpenRouter (Nemotron) worked as second family.
- `rebuild_silver_names.py --stale` would have rewritten 158 good names badly; use `--ids`.

## Verify on resume
- `git log --oneline -1 origin/master` — at or after `2e6ace6` (PR #35 merge)
- `docker exec smetka-postgres-1 psql -U smetka -d smetka -Atc "select count(*) from gold_products"` — ~41,265
- quality report g33 — 0
