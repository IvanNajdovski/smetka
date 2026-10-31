# dm + Zegin silver names and brands — handoff 2026-10-31

## Goal
Get Zegin and dm silver ready for gold: Macedonian + English names, brands, sizes, and an empty admin review queue (`/admin/to-review`).

## Where things are
- Repo / branch: `smetka` / `claude/montenegro-brand-cleanup` (pushed: yes)
- PR: https://github.com/IvanNajdovski/smetka/pull/48 — merged, CI green (Node + Python)
- Last commit: `a1733b0` (block product-word brand names), plus this note
- No DB snapshot since 30 Oct. **One is due**; the user takes it (`pnpm db:snapshot`).

## Done (database work: logs in `data/logs/`, nothing to commit)
- **Zegin names:** all 8,970 in-scope rows have Claude-written Macedonian + English names.
  - Written by three cloud sessions from `silver-input` `zegin-names/names_01..05`; answers in `answers_01..05`.
  - Imported with `services/ingest/import_name_answers.py`; undo logs in `name_answers_import_*.json`.
  - Checked: every id once, no Cyrillic in English, samples read against listings.
  - Counts: 9,359 of 9,584 rows have English; 8 still flagged for review.
- **Zegin fixes:**
  - GRATIS stripped from 162 names;
  - NES.NAN rows moved from Нафазол to Нан;
  - 88 bogus sizes cleared or set to the pack count (`zegin_bogus_sizes_20261031.json`).
- **dm:**
  - Units made Cyrillic in dm and Zegin names: 5,669 rows (250ml → 250мл).
  - Gemini English on 4,080 rows; it stopped on quota.
  - 230 lost codes put back and 87 glued brand words split (`dm_name_codes_*.json`).
  - Brands renamed: Бејбилав/Babylove, Dein Bestes, Diffeel, SEINZ, Visiomax, S-quitofree, Саубер/SauBär.
- **dm store brands:** 19 brands (2,597 rows) have `private_label_chain_id` = dm. The source is dm's own page https://www.dm.mk/za-dm/dm-marki (24 brands; Balea Men, S-he and the three "und Sicher" lines have no rows yet).
- **Review queue**, from 3,382 to about 615:
  - categories 5 → 0;
  - English 1,288 → 38, read by hand (`en_review_pass_*.json`);
  - brands 2,089 → 577: 142 branded and 1,370 generic items unbranded (`brand_queue_pass_*.json`).
- **Brand clean-up:**
  - English names fixed: Becutan, Baby Nova, Beefeater, Canbebe, Black Up.
  - New brands: Тру Меч/True Match (L'Oréal), Лип Смакер, Томи Типи/Tommee Tippee.
  - Junk brands deleted: Витамин, Чага, Тиулак, Санцова, Подарок Сет.
  - Џејк Мултивитамин merged into Јејк.
- Tests: `uv run pytest -q` passes (682 passed, 10 xfailed).

## Next steps
1. After the 09:07 gold run (it uses gemini-3.1-flash-lite), finish dm English, which continues from where it stopped:
   `LLM_MATCH_GEMINI_MODEL=gemini-3.5-flash-lite uv run python -u translate_silver_names.py --provider gemini --chains dm_mk --apply`
2. The same command with `--chains zegin --exclude-ids ../../data/silver-input/zegin-names/sent_to_claude_ids.txt` picks up the 60 Zegin rows that failed on bad JSON.
3. dm gaps:
   - 467 rows with no category: `backfill_silver_categories.py --provider gemini`, with the same model env var;
   - about 60 rows in the brand queue.
4. Read the new Gemini English that gets flagged for review (about 1 in 5 on dm) the same way as on 31 Oct.
5. Then ask the user about releasing Zegin and dm from `GOLD_HOLD_CHAINS`.

## Decisions (user's, with reasons)
- Cloud Claude sessions for name batches: allowed on the default plan for these runs (asked explicitly on 31 Oct). Still ask before every new cloud run.
- GRATIS is dropped from names; it marks a free gift, so the item is the same product. "1+1 gratis" sets keep it.
- The 27 Oct questions (12-row category table, Napol Europa, Натур Премиум Штаерско, the nine unsure merges) were all answered and applied on 27 Oct. Don't ask again.

## Blockers / needs from the user
- Snapshot due: `pnpm db:snapshot`.
- 577 brand-queue rows: mostly Zegin prefixes nobody has decoded (LC, ED, SYN., BH, FE, PO, Mizra, С"С). The user may know them.
- 38 English names that can't be decoded from the listing.
- Brand **Неон** has no rows but has a website (stabilo.com); delete it only on the user's OK.

## Gotchas found
- `translate_silver_names.py --limit 0` means no limit, and it makes real (dry-run) Gemini calls. Not documented yet.
- Gemini can't fix Zegin's abbreviated Latin listings: it drops numbers and doesn't write Macedonian. Claude sessions did it well (about 3,000 rows per 30 min). Not documented yet.
- `silver_names_backfill.py` step 5 (Spar keyboard rule) mangles dm and Zegin names, so use only `cyrillic_units()` for them.

## Verify on resume
- `cd services/ingest && uv run pytest -q` — expected: 682 passed.
- Zegin vs dm English count (`count(canonical_name_en)` per chain) — expected: zegin 9,359; dm_mk 4,089 or more.
