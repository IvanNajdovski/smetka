"""Pipeline run rows for the admin panel's Runs page (ingest_runs,
silver_runs, gold_runs; migration 0049).

services/api's IngestSchedulerService opens an ingest or gold row, passes
its id as SMETKA_RUN_ID and closes it (status, exit code) when the script
exits. The scripts add what they did through this module. Without
SMETKA_RUN_ID (a run from the shell) the ingest and gold calls do nothing;
silver rows are written either way, linked to the ingest run when there is
one.

Writing a run row must never stop a pipeline run: every call catches its
own errors and prints a warning.

run_gold_daily.sh calls the CLI:
    uv run python run_log.py gold-step <name>
    uv run python run_log.py gold-finish [--sync-aborted]
"""
import json
import os
import sys
from datetime import date, datetime, timezone
from pathlib import Path

import db

ROOT = Path(__file__).resolve().parents[2]


def run_id() -> str | None:
    return os.environ.get("SMETKA_RUN_ID") or None


def _safe(fn):
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except Exception as e:  # noqa: BLE001 — see the module docstring
            print(f"  run log: {fn.__name__} failed ({e})", file=sys.stderr)
            return None
    return wrapper


@_safe
def ingest_chain(chain: str, outcome: str, as_of: str | None = None, error: str | None = None,
                 day: date | None = None) -> None:
    """One chain's outcome in this ingest run: ingested | archive_failed |
    not_out | already | probe_failed. An ingested chain gets the number of
    listings first seen that day."""
    rid = run_id()
    if not rid:
        return
    with db.connect() as conn:
        new = None
        if outcome == "ingested":
            new = conn.execute(
                """select count(*) from raw_products r join chains c on c.id = r.chain_id
                   where c.slug = %s and r.first_seen = %s""",
                (chain, day or date.today()),
            ).fetchone()[0]
        entry = {"chain": chain, "outcome": outcome, "asOf": as_of, "newListings": new, "error": error}
        conn.execute(
            """update ingest_runs set chains = chains || %s::jsonb,
                      ingested_count = ingested_count + %s
               where id = %s""",
            (json.dumps([entry]), 1 if outcome == "ingested" else 0, rid),
        )


@_safe
def silver_start(day: date, until: date | None, per_chain: dict[str, int]) -> str:
    with db.connect() as conn:
        return str(conn.execute(
            """insert into silver_runs (ingest_run_id, day, until_day, listings_found, per_chain)
               values (%s, %s, %s, %s, %s::jsonb) returning id""",
            (run_id(), day, until, sum(per_chain.values()), json.dumps(per_chain)),
        ).fetchone()[0])


@_safe
def silver_finish(silver_run_id: str | None, status: str, *, created: int = 0, linked: int = 0,
                  still_without: int = 0, chains_left: list[str] | None = None,
                  errors: list[str] | None = None, report_file: str | None = None) -> None:
    if not silver_run_id:
        return
    with db.connect() as conn:
        conn.execute(
            """update silver_runs set finished_at = now(), status = %s, silver_created = %s,
                      prices_linked = %s, still_without = %s, chains_left = %s, errors = %s,
                      report_file = %s
               where id = %s""",
            (status, created, linked, still_without, chains_left or [], errors or [], report_file,
             silver_run_id),
        )


@_safe
def gold_step(step: str) -> None:
    rid = run_id()
    if not rid:
        return
    entry = {"step": step, "startedAt": datetime.now(timezone.utc).isoformat()}
    with db.connect() as conn:
        conn.execute("update gold_runs set steps = steps || %s::jsonb where id = %s",
                     (json.dumps([entry]), rid))


@_safe
def gold_finish(sync_aborted: bool) -> None:
    """Counted from the database: gold products and silver links created
    since the run started, gold products by number of chains, and the
    files the run wrote."""
    rid = run_id()
    if not rid:
        return
    with db.connect() as conn:
        started = conn.execute("select started_at from gold_runs where id = %s", (rid,)).fetchone()[0]
        created = conn.execute("select count(*) from gold_products where created_at >= %s", (started,)).fetchone()[0]
        linked = conn.execute("select count(*) from silver_products_gold_product where created_at >= %s",
                              (started,)).fetchone()[0]
        multi = dict(conn.execute(
            """select n::text, count(*) from (
                 select count(distinct s.chain_id) n from silver_products_gold_product l
                 join silver_products s on s.id = l.silver_product_id group by l.gold_product_id) q
               where n >= 2 group by n order by n""").fetchall())
        quality = ROOT / "data" / "logs" / f"quality_{date.today():%Y%m%d}.md"
        snaps = sorted((ROOT / "data" / "db-snapshots").glob("*.dump"), key=lambda p: p.stat().st_mtime)
        snapshot = snaps[-1] if snaps and snaps[-1].stat().st_mtime >= started.timestamp() else None
        conn.execute(
            """update gold_runs set sync_aborted = %s, gold_created = %s, silver_linked = %s,
                      multi_chain = %s::jsonb, quality_report = %s, snapshot_file = %s
               where id = %s""",
            (sync_aborted, created, linked, json.dumps(multi),
             str(quality.relative_to(ROOT)) if quality.exists() else None,
             str(snapshot.relative_to(ROOT)) if snapshot else None, rid),
        )


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "gold-step" and len(sys.argv) == 3:
        gold_step(sys.argv[2])
    elif cmd == "gold-finish":
        gold_finish("--sync-aborted" in sys.argv)
    else:
        raise SystemExit(__doc__)
