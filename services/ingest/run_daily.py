#!/usr/bin/env python3
"""
The actual daily job: archive -> reseed stores -> parse today.

Reseeding runs every day, not just once, specifically so a chain adding or
closing stores is picked up automatically the same day — archiver.py already
discovers new stores on its own (no hardcoded list), but without a fresh
seed_stores.py run first, parse.py has nothing in `stores` to resolve a new
store's external_id against and silently skips it (warns, doesn't crash —
see parse.py's docstring). seed_stores.py is cheap (two API/HTML calls, a
couple of seconds) — there's no real cost to running it daily instead of
only when someone remembers a store list changed.

**The old apply_known_aliases()/apply_known_categories() backfill steps
were retired 2026-09-19**, alongside match.py and the `products`/
`product_aliases` tables they backfilled (see
services/ingest/CLAUDE.md's "products/productAliases retired" note) — no
replacement step needed here: build_silver_products.py resolves each
chain's own rows directly (no "inherit from an already-matched sibling"
step the old per-alias-cache design required), on its own separately-run
cadence, not as part of this daily job.

Run (this is what cron/DSM Task Scheduler should actually call, not
archiver.py alone):
    uv run run_daily.py
"""

from datetime import date

import archiver
import parse
import seed_stores

if __name__ == "__main__":
    archiver.run()
    seed_stores.run()
    today = date.today()
    parse.run(today, today)
