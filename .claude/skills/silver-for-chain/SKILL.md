---
name: silver-for-chain
description: Build silver_products rows for one chain through staging, check them, promote them, and fill gaps. Use when asked to build, import or match silver/products for a chain.
---

# Build silver for a chain (staging first)

Work in `services/ingest`. This spends LLM quota: run small first.

1. **Pick the provider.** Gemini is the default
   (`LLM_MATCH_GEMINI_MODEL=gemini-3.1-flash-lite`). Not Workers AI for
   categories, not Groq for brands (see CLAUDE.md "LLM providers").
2. **Small slice**: `uv run build_silver_products.py --chains <chain> --staging --provider gemini --like "<common word>"`.
   Read 20 staged rows: brand, variant, size, category, `canonical_name`.
3. **Full run**: same without `--like`. It's resumable; if it stops on quota,
   re-run later. Check progress with row counts, not the exit message.
4. **Promote**: `uv run promote_silver_staging.py --chains <chain>` (report),
   read the dropped (ungrounded) rows, then `--apply`.
5. **Fill gaps** (both resume on their own):
   `uv run backfill_silver_categories.py --provider gemini` and
   `uv run backfill_silver_brands.py --provider gemini --chains <chain>`.
   Use `--chunk 5` for a stubborn category tail.
6. **Review new brands** the run created (about half are usually junk):
   add junk names to `data/blocked_brand_names.txt` and fix with the
   `brand-fix-pass` skill. If the chain types Macedonian in Latin (like Spar),
   run `uv run python cyrillize_spar_names.py` (dry run), then `--apply`.
7. **Confirm and snapshot** (`data-snapshot` skill). Gold picks the rows up in
   the next `run_gold_daily.sh` (or `build_gold_products.py sync --like` to try a slice).
