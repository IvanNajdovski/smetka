"""Is every chain in for today? Exit 0 when yes, 1 when not (and say
what's missing). The API scheduler asks after each run_daily.py and
poll_daily.py ends, and starts run_gold_daily.sh (the passes across chains)
on the first yes; 17:00 is its fallback.

"In" means: today's run_daily.py has finished (ok or failed: a chain whose
site is down mustn't hold gold back all day), and every chain with a
freshness probe has been ingested today (poll_daily's state file). From
16:00 poll_daily ingests a probed chain whatever its stamp says, so this is
normally true by ~16:30. A chain that republishes later still gets its own
gold sync; its cross-chain merge waits for the next day's run.

    uv run day_complete.py [YYYY-MM-DD]
"""

import json
import sys
from datetime import date, datetime

import db
import freshness
from poll_daily import STATE_DIR


def missing(day: date) -> list[str]:
    out = []
    with db.connect() as conn:
        finished = conn.execute(
            """select 1 from ingest_runs
               where job = 'run_daily' and status <> 'running' and finished_at is not null
                 and (started_at at time zone 'Europe/Skopje')::date = %s
               limit 1""",
            (day,),
        ).fetchone()
    if not finished:
        out.append("run_daily.py")
    state_path = STATE_DIR / f"poll_state_{day:%Y%m%d}.json"
    state = json.loads(state_path.read_text()) if state_path.exists() else {}
    out += sorted(c for c in freshness.PROBES if c not in state)
    return out


if __name__ == "__main__":
    day = datetime.strptime(sys.argv[1], "%Y-%m-%d").date() if len(sys.argv) > 1 else date.today()
    left = missing(day)
    if left:
        print(f"{day}: waiting for {', '.join(left)}")
        sys.exit(1)
    print(f"{day}: every chain is in")
