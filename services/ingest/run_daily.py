#!/usr/bin/env python3
"""
The daily MK job: archive -> reseed stores -> parse today. No LLM calls.

seed_stores.py runs every day, before parse.py: archiver.py discovers a
chain's new stores on its own, but parse.py skips any store not yet in
`stores`, so without a fresh seed a new store's prices would be dropped
until someone re-ran it. It costs a couple of seconds.

This is what the scheduler calls (services/api's IngestSchedulerModule,
10:35 daily), not archiver.py alone:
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
