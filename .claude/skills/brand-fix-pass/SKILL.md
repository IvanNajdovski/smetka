---
name: brand-fix-pass
description: Fix mis-branded silver rows, merge/rename/split brands and clean brand aliases without breaking names or gold. Use when brands are wrong, duplicated, junk, or rows sit under the wrong brand.
---

# Brand fix pass

Work in `services/ingest`. Rules (CLAUDE.md "Brands"): judge a brand by its
products, never its name alone; never auto-delete a brand with a website or
logo; a product line is its own brand with `manufacturer_id` set.

1. **Look first**: list the brand's rows (raw_string, chain) before changing
   anything. A whole brand looking "inconsistent" usually means a diverse
   maker; a minority of odd rows is the real problem.
   For a maker and its line split across two brands (Рошен / Ловита), start
   from `uv run python find_line_splits.py`: the rows each way and the
   gold pairs to merge after the move.
2. **Write ops** to a JSON file and run
   `PYTHONPATH=. uv run python brand_fix_ops.py ops.json`:
   `["move", FROM, REGEX, TO]`, `["merge", FROM, INTO]` (add `"ok-url"` only
   if the user approved merging a brand with a website),
   `["rename", BRAND, NAME, NAME_EN]`, `["alias", BRAND, RAW, TO|null]`.
   For a regex move, compare the matched count with the rows you reviewed.
3. **Remove the cause, not just the rows**: delete the `brand_aliases` entry
   that mapped the wrong text (a generic word as an alias brands every row
   containing it). For text that belongs to two brands, add a rule to
   `brand_rules.py` and run `uv run reapply_brand_rules.py` (dry run, then
   `--apply`). Add junk names to `data/blocked_brand_names.txt`.
4. **Names**: `uv run rebuild_silver_names.py --stale --dry-run`, then without
   `--dry-run`. Prefer `--stale` over `--brand`. A merge makes the old name
   an alias of the target, so `--stale` misses merged rows (and rows whose
   brand you removed): pass their ids with `--ids FILE` instead. Read the
   whole `--stale` dry run; it also picks up old unrelated rows. If Spar rows changed, run
   `uv run python cyrillize_spar_names.py --apply`.
5. Check `uv run quality_checks.py` (b-checks) and snapshot (`data-snapshot`).
