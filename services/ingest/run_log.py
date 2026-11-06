"""Pipeline run rows for the admin panel's Runs page (migration 0049):
ingest_runs + ingest_run_chains, silver_runs, gold_runs.

services/api's IngestSchedulerService opens an ingest or gold run, passes
its id as SMETKA_RUN_ID and closes it (status, exit code) when the script
exits. The scripts add what they did through this module:

- ingest: one ingest_run_chains row per chain, filled stage by stage
  (poll_daily's probe, archiver.py's archive, parse.py's parse), so the page
  shows a chain archiving, parsing, done or failed while the run goes on;
- silver: new_listings.py opens and closes its own silver_runs row, also on
  a manual run (linked to the ingest run when there is one);
- gold: run_gold_daily.sh records each step and, at the end, the counts.

A run's silver rows and gold links aren't copied here: they are the rows
created (links: or moved, see silver_products_gold_product.moved_at)
between the run's started_at and finished_at.

Without SMETKA_RUN_ID (a run from the shell) the ingest and gold calls do
nothing. Writing a run row must never stop a pipeline run: every call
catches its own errors and prints a warning.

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


def _upsert_chain(conn, rid: str, chain: str, cols: dict) -> None:
    names = list(cols)
    conn.execute(
        f"""insert into ingest_run_chains (ingest_run_id, chain, {', '.join(names)})
            values (%s, %s, {', '.join(['%s'] * len(names))})
            on conflict (ingest_run_id, chain) do update set
            {', '.join(f'{n} = excluded.{n}' for n in names)}""",
        (rid, chain, *cols.values()),
    )


@_safe
def chain_probe(chain: str, probe: str, as_of: str | None = None, error: str | None = None) -> None:
    """poll_daily's verdict: due | deadline | not_out | already | probe_failed.
    A chain that isn't due skips both stages."""
    rid = run_id()
    if not rid:
        return
    cols = {"probe": probe, "as_of": as_of, "error": error}
    if probe not in ("due", "deadline"):
        cols |= {"archive_status": "skipped", "parse_status": "skipped"}
    with db.connect() as conn:
        _upsert_chain(conn, rid, chain, cols)


@_safe
def chain_archive(chain: str, status: str, files: int | None = None, new_files: int | None = None,
                  error: str | None = None) -> None:
    """archiver.py: running when it starts the chain, then ok | failed."""
    rid = run_id()
    if not rid:
        return
    now = datetime.now(timezone.utc)
    cols = {"archive_status": status}
    if status == "running":
        cols["archive_started_at"] = now
    else:
        cols |= {"archive_finished_at": now, "archive_files": files, "archive_new_files": new_files}
        if status == "failed":
            cols |= {"parse_status": "skipped", "error": error}
    with db.connect() as conn:
        _upsert_chain(conn, rid, chain, cols)


@_safe
def chain_parse(chain: str, status: str, day: date | None = None, rows: int | None = None,
                stores: int | None = None, new_prices: int | None = None, error: str | None = None) -> None:
    """parse.py: running, then ok (with its counts and the listings first
    seen that day) | failed. An ok parse counts the chain as ingested."""
    rid = run_id()
    if not rid:
        return
    now = datetime.now(timezone.utc)
    with db.connect() as conn:
        cols = {"parse_status": status}
        if status == "running":
            cols["parse_started_at"] = now
        else:
            cols |= {"parse_finished_at": now, "parse_rows": rows, "parse_stores": stores, "new_prices": new_prices}
            if status == "failed":
                cols["error"] = error
            else:
                cols["new_listings"] = conn.execute(
                    """select count(*) from raw_products r join chains c on c.id = r.chain_id
                       where c.slug = %s and r.first_seen = %s""",
                    (chain, day or date.today()),
                ).fetchone()[0]
        _upsert_chain(conn, rid, chain, cols)
        if status == "ok":
            conn.execute("update ingest_runs set ingested_count = ingested_count + 1 where id = %s", (rid,))


@_safe
def silver_start(day: date, until: date | None, found: int) -> str:
    with db.connect() as conn:
        return str(conn.execute(
            """insert into silver_runs (ingest_run_id, day, until_day, listings_found)
               values (%s, %s, %s, %s) returning id""",
            (run_id(), day, until, found),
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
    """Counts since the run started: gold products created, silver links
    created and moved; gold products by number of chains; the files the
    run wrote."""
    rid = run_id()
    if not rid:
        return
    with db.connect() as conn:
        started = conn.execute("select started_at from gold_runs where id = %s", (rid,)).fetchone()[0]
        created = conn.execute("select count(*) from gold_products where created_at >= %s", (started,)).fetchone()[0]
        linked, moved = conn.execute(
            """select count(*) filter (where created_at >= %s),
                      count(*) filter (where created_at < %s and moved_at >= %s)
               from silver_products_gold_product""", (started, started, started)).fetchone()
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
                      silver_moved = %s, multi_chain = %s::jsonb, quality_report = %s, snapshot_file = %s
               where id = %s""",
            (sync_aborted, created, linked, moved, json.dumps(multi),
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
