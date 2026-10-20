# Catalog: gold reviews, new-chain silver, categories — handoff 2026-10-20

## Goal
Keep gold clean while Zito's cross-chain merges land; build silver for Dim and
Zurmarket (then dm, Zegin); double-check the user's /admin category reviews.

## Where things are
- Repo / branch: `smetka` / `claude/catalog-followups` (pushed: yes)
- PR #38 (Zito release, Dim/Zurmarket keyboard fix, blocklist, plan doc) — MERGED, CI green
- Last commit before this note: `36abd1e handoff: MySQL blocks Ubuntu 26.04 upgrade` (another session's note; leave it)
- `cd services/ingest && uv run pytest -q` → 487 passed, 10 xfailed (2026-10-20)

## Done (DB work, logs in data/logs/)
- Zito released to gold (`b3552c4`); daily runs 10-18 and 10-19 merged Zito. Merge reviews: `merge_review_fix_2026101{7,8,9}.json`, `merge_review_fix_g26_2026101{7,8}.json`, `g32_joins_20261018.json` (120 cross-department joins).
- Dim/Zurmarket names typed in old Macedonian keyboard setting: `parsers/ceni_zur.py clean_name()` + 219k stored rows fixed (`d2586a8`).
- `GOLD_HOLD_CHAINS = {dim, zurmarket, dm_mk, zegin}` in `services/ingest/build_gold_products.py`.
- User category reviews double-checked and fixed: `category_review_fixes_2026101{8,9,9b}.json`; liners vs pads `pads_category_fix_20261017.json`; all bitters → Аперитиви и горчливи ликери; Malena pencils; Terea → Електронски цигари. Rules saved in memory `category_conventions.md`.
- Brands: Štark lines folded into Соко Штарк (user decision); 8 duplicate-brand merges; Zito +21 brands.
- Plan written: `docs/barcodes-and-product-data.md` (RS/HR barcode matching, OFF product data, basket quality score).

## In progress
- Silver staging: Dim 6,224 staged (4,269 branded; ~250 left, mostly socks/cups); Zurmarket 135 of ~9,300. Run stops when `gemini-3.5-flash-lite` free quota (resets 09:00) runs out; skipped chunks retry next run:
  `cd services/ingest && LLM_MATCH_GEMINI_MODEL=gemini-3.5-flash-lite uv run build_silver_products.py --chains zurmarket --staging --provider gemini`
- Gold: Zito multi-chain-merge stopped at request 496/964 on 10-19 (quota); 09:07 cron continues it.
- Last snapshot is `smetka-20261019T083836Z`; the 10-19 afternoon category fixes are NOT in a snapshot yet (user stopped the snapshot command on 10-20 — ask before snapshotting).

## Next steps
1. After the 09:07 run: review its merges the same way (flag script pattern: price ×1.5, variant words, numbers; read flagged; split/move with the fix-script pattern), then g26/g32.
2. Continue Zurmarket silver; when a chain is complete: alias-match unbranded, promote (`promote_silver_staging.py --chains X`), brand backfill, brand-fix-pass, names, snapshot.
3. Then dm (OCR names need cleanup first) and Zegin (pharmacy Latin abbreviations).

## Decisions (user's)
- Štark lines (Smoki, Bananica, Nela, Neda, Menaž, Najlepše Želje) stay under brand Соко Штарк; names "СОКО ШТАРК <Line> …".
- Bitters vs liqueurs, Turkish vs instant coffee, liners vs pads, face/eyes/lips kept separate — see memory `category_conventions.md`.
- Gemini stays the main silver model.

## Blockers / needs from the user
- Model test (10-19, 30 names): Qwen 3.8 on Groq usable (3 s, ~5/27 brand misses), OpenRouter free models slow/unavailable, gpt-oss-120b on Groq 400s. Waiting on user OK to test Qwen on ~150 Dim names and use it as quota backup. Grok (xAI) is paid — not used without OK.

## Gotchas found
- Postgres container restarted 2026-10-19 14:41 (Docker restart, not ours) — killed the silver run's connection; just rerun.
- Spar names use `\` for Ѓ ("KESE ZA \UBRE") — use full exact names in LIKE prefixes.

## Verify on resume
- `psql "$DATABASE_URL" -c "select ch.slug, count(*) from silver_products_staging st join chains ch on ch.id=st.chain_id group by 1"` — dim ≥6224, zurmarket ≥135
- `uv run quality_checks.py | grep -E '^g2[2-7]|^g3[23]'` — g22–g25, g27, g33 = 0
