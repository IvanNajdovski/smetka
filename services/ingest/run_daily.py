#!/usr/bin/env python3
"""
The actual daily job: archive -> reseed stores -> parse today -> backfill
known aliases.

Reseeding runs every day, not just once, specifically so a chain adding or
closing stores is picked up automatically the same day — archiver.py already
discovers new stores on its own (no hardcoded list), but without a fresh
seed_stores.py run first, parse.py has nothing in `stores` to resolve a new
store's external_id against and silently skips it (warns, doesn't crash —
see parse.py's docstring). seed_stores.py is cheap (two API/HTML calls, a
couple of seconds) — there's no real cost to running it daily instead of
only when someone remembers a store list changed.

The apply_known_aliases() step matters for the same reason —
without it, today's freshly-parsed rows for an already-matched (chain,
raw_string) pair would sit at product_id=NULL forever: matching only ever
updates the price_observations rows that existed at the moment an alias
was written, and nothing else in the pipeline revisits an already-aliased
pair (see match.py's apply_known_aliases() docstring). Cheap (one indexed
UPDATE), so it runs unconditionally, not just when llm_match.py also ran
that day.

apply_known_categories() is the same idea for categories.py's
categoryId backfill — a KAM/dim/zurmarket alias (no category data of its
own) inherits its product's category the moment cross-chain matching links
it to a product some other chain's alias already classified. Also cheap,
also unconditional.

Run (this is what cron/DSM Task Scheduler should actually call, not
archiver.py alone):
    uv run run_daily.py
"""

from datetime import date

import archiver
import db
import parse
import seed_stores
from categorize import apply_known_categories
from match import apply_known_aliases

if __name__ == "__main__":
    archiver.run()
    seed_stores.run()
    today = date.today()
    parse.run(today, today)
    with db.connect() as conn:
        n = apply_known_aliases(conn)
        print(f"apply_known_aliases: {n} row(s) backfilled")
        n = apply_known_categories(conn)
        print(f"apply_known_categories: {n} product(s) backfilled")
