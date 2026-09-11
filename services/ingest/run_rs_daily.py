#!/usr/bin/env python3
"""RS (Serbia) daily job: rs_fetch -> parse_rs (today only).

Deliberately SEPARATE from run_daily.py (MK's daily job) and its own
schedule — see services/ingest/CLAUDE.md's "RS ingest" section: this is a
bulk portal pull (conditional-GET against data.gov.rs, one dataset file
per trader, months-deep time series collapsed to "latest observation
wins"), not a same-day-publication race the way MK's archiver.py is, so
there's no reason to run it at MK's 10:35 mandate-driven time or interleave
it with MK's own pipeline.

Added 2026-09-01 — wired into services/api's IngestSchedulerService the
same day, after the RS pipeline was found to have only ever run once
(2026-08-30, a one-time historical pull) despite services/ingest/CLAUDE.md
describing it as meant to run "on its own schedule" — that schedule was
never actually created until now.

Run:
    uv run run_rs_daily.py
"""

from datetime import date

import parse_rs
import rs_fetch

if __name__ == "__main__":
    rs_fetch.run()
    today = date.today()
    parse_rs.run(today, today)
