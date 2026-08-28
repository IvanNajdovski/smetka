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
