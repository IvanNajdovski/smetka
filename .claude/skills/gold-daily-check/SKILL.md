---
name: gold-daily-check
description: Check how the unattended daily gold run and quality report went, and decide what needs action. Use when asked how the pipeline/gold run/data quality is doing today.
---

# Daily gold check

`run_gold_daily.sh` runs from the API scheduler once every chain is in for the day (`day_complete.py`; 17:00 at the latest), with no session; each chain already had its own gold sync right after its parse (`gold_runs` source `chain_sync`). Read its output
cheaply:

1. `tail -n 60 data/logs/gold_daily_$(date +%Y%m%d).log`: did sync finish or
   abort on quota ("aborting rest of the run")? Did the merges and splits run?
   Did the snapshot succeed?
2. `cat data/logs/quality_$(date +%Y%m%d).md`: one line per check, growth
   since the last report, errors first. Open the `.json` only for a check
   you're acting on, and only that check (keys are like `g26_price_spread`:
   `jq '.checks | with_entries(select(.key | startswith("g26")))'`).
3. Report: run status, the checks that grew, and a suggested next action per
   grown check (brand issues → `brand-fix-pass`; wrong gold groups →
   `build_gold_products.py recheck-merges --dry-run` or
   `split_bad_gold_groups.py`). Don't apply fixes without asking.
