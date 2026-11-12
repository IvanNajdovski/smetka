---
name: silver-for-chain
description: Build silver_products rows for one chain through staging, check them, promote them, and fill gaps. Use when asked to build, import or match silver/products for a chain.
---

# Build silver for a chain (staging first)

Work in `services/ingest`. Two routes; both end in staging, then promotion.

- **Main route for a new chain: a Claude cloud session, no API quota.**
  `uv run silver_offline.py export --chain <chain> --out ../../data/silver-input`
  writes names, brands and categories; push them to the `silver-input`
  branch, and a cloud session follows `docs/tasks/silver-offline.md` to
  answer. Then `uv run silver_offline.py import --chain <chain> --names <dir>/names.jsonl --answers <answers.jsonl>`
  (dry run), then `--apply`, which writes `silver_products_staging`.
  Continue at step 4.
- **API route** (`build_silver_products.py`), steps 1-3 below. It spends
  LLM quota, so run small first.

1. **Pick the provider.** Gemini with
   `LLM_MATCH_GEMINI_MODEL=gemini-3.5-flash-lite`. Each Gemini model has its
   own free daily quota, and `gemini-3.1-flash-lite` (the default) is what
   the daily `run_gold_daily.sh` job spends; a silver run on it starves that
   day's gold merges. Not Workers AI for categories, not Groq for brands
   (see CLAUDE.md "LLM providers").
2. **Small slice**: `uv run build_silver_products.py --chains <chain> --staging --provider gemini --like "<common word>"`.
   Read 20 staged rows: brand, variant, size, category, `canonical_name`.
3. **Full run**: same without `--like`. It's resumable; if it stops on quota,
   re-run later. Check progress with row counts, not the exit message.
4. **Promote**: `uv run promote_silver_staging.py --chains <chain>` (report),
   read the dropped (ungrounded) rows, then `--apply`. Then take a **kept**
   snapshot: `pnpm db:snapshot -- --keep "<chain> promoted to silver: <n> rows"`
   (`data-snapshot` skill, "Milestones").
5. **Fill gaps** (both resume on their own):
   `uv run backfill_silver_categories.py --provider gemini` and
   `uv run backfill_silver_brands.py --provider gemini --chains <chain>`,
   with the same `LLM_MATCH_GEMINI_MODEL=gemini-3.5-flash-lite`.
   Use `--chunk 5` for a stubborn category tail.
6. **Review new brands** the run created (about half are usually junk):
   add junk names to `data/blocked_brand_names.txt` and fix with the
   `brand-fix-pass` skill. If the chain types Macedonian in Latin (like Spar),
   run `uv run python cyrillize_spar_names.py` (dry run), then `--apply`.
7. **Confirm and snapshot** (`data-snapshot` skill). Gold picks the rows up in
   the next `run_gold_daily.sh` (or `build_gold_products.py sync --like` to try a slice).
