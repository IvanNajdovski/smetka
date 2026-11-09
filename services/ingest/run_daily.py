#!/usr/bin/env python3
"""
The daily MK job: archive -> reseed stores -> parse today -> new products
(new_listings.py: silver + English names for listings seen for the first
time; free providers, tens of rows a day).

seed_stores.py runs every day, before parse.py: archiver.py discovers a
chain's new stores on its own, but parse.py skips any store not yet in
`stores`, so without a fresh seed a new store's prices would be dropped
until someone re-ran it. It costs a couple of seconds.

Chains with a freshness probe are left to poll_daily.py (every 30 min,
as soon as their list is out); this covers the rest. `--all` takes every
chain (a manual catch-up run).

This is what the scheduler calls (services/api's IngestSchedulerModule,
11:00 daily), not archiver.py alone:
    uv run run_daily.py [--all]
"""

import sys
from datetime import date

import archiver
import freshness
import new_listings
import parse
import seed_stores

if __name__ == "__main__":
    chains = None if "--all" in sys.argv else [c for c in archiver.CHAINS if c not in freshness.PROBES]
    # archiver exits non-zero when a chain fails (a site down): still parse
    # the chains that archived, then fail the run so the log shows it
    try:
        archiver.run(chains)
        archive_failed = None
    except SystemExit as e:
        archive_failed = e
    seed_stores.run(chains)
    today = date.today()
    # a chain whose parse fails is rolled back and the others go on; the
    # run still fails at the end so its status says so
    try:
        parse.run(today, today, set(chains) if chains else None)
        parse_failed = None
    except SystemExit as e:
        parse_failed = e
    new_listings.run(today)
    if archive_failed is not None or parse_failed is not None:
        raise archive_failed or parse_failed
