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

Records carry the run that made them (migration 0051): db.connect() puts
the run ids in session settings and triggers stamp raw_products.ingest_run_id,
silver_products.silver_run_id, gold_products.gold_run_id and the links'
gold_run_id / moved_by_gold_run_id. A build run by hand opens a run of its
own (manual_run), so its records are tagged too.

Without a run id (a run from the shell) the ingest and gold calls do
nothing. Writing a run row must never stop a pipeline run: every call
catches its own errors and prints a warning.

run_gold_daily.sh calls the CLI:
    uv run python run_log.py gold-step <name>
    uv run python run_log.py gold-finish [--sync-aborted]
"""
import json
import os
import sys
from contextlib import contextmanager
from datetime import date, datetime, timezone
from pathlib import Path

import db
from psycopg.types.json import Jsonb

ROOT = Path(__file__).resolve().parents[2]


def run_id(kind: str = "ingest") -> str | None:
    return db.run_id(kind)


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
def chain_archive_progress(chain: str, progress: dict[str, list[int]]) -> None:
    """archiver.py while it downloads: per store [done, total, failed] pages,
    for the admin's store list (ingest_run_chains.archive_progress)."""
    rid = run_id()
    if not rid:
        return
    with db.connect() as conn:
        _upsert_chain(conn, rid, chain, {"archive_progress": Jsonb(progress)})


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
            else:  # listings this run saw first
                cols["new_listings"] = conn.execute(
                    """select count(*) from raw_products r join chains c on c.id = r.chain_id
                       where c.slug = %s and r.ingest_run_id = %s""",
                    (chain, rid),
                ).fetchone()[0]
        _upsert_chain(conn, rid, chain, cols)
        if status == "ok":
            conn.execute("update ingest_runs set ingested_count = ingested_count + 1 where id = %s", (rid,))


@_safe
def silver_start(day: date, until: date | None, found: int, source: str | None = None) -> str:
    """Opens a silver run and makes it this process's silver run
    (SMETKA_SILVER_RUN_ID), so the silver rows built next carry its id."""
    ingest = run_id("ingest")
    with db.connect() as conn:
        sid = str(conn.execute(
            """insert into silver_runs (ingest_run_id, day, until_day, listings_found, source)
               values (%s, %s, %s, %s, %s) returning id""",
            (ingest, day, until, found, source or ("ingest" if ingest else "manual")),
        ).fetchone()[0])
    os.environ["SMETKA_SILVER_RUN_ID"] = sid
    return sid


@_safe
def silver_created(silver_run_id: str | None) -> int:
    if not silver_run_id:
        return 0
    with db.connect() as conn:
        return conn.execute("select count(*) from silver_products where silver_run_id = %s",
                            (silver_run_id,)).fetchone()[0]


@_safe
def silver_finish(silver_run_id: str | None, status: str, *, created: int = 0, linked: int = 0,
                  still_without: int = 0, chains_left: list[str] | None = None,
                  errors: list[str] | None = None, report_file: str | None = None) -> None:
    if os.environ.get("SMETKA_SILVER_RUN_ID") == silver_run_id:
        del os.environ["SMETKA_SILVER_RUN_ID"]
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
    rid = run_id("gold")
    if not rid:
        return
    entry = {"step": step, "startedAt": datetime.now(timezone.utc).isoformat()}
    with db.connect() as conn:
        conn.execute("update gold_runs set steps = steps || %s::jsonb where id = %s",
                     (json.dumps([entry]), rid))


@_safe
def gold_finish(sync_aborted: bool) -> None:
    """What the run made (by run id): gold products created, silver links
    created and moved; gold products by number of chains; the files the
    run wrote."""
    rid = run_id("gold")
    if not rid:
        return
    with db.connect() as conn:
        started = conn.execute("select started_at from gold_runs where id = %s", (rid,)).fetchone()[0]
        created = conn.execute("select count(*) from gold_products where gold_run_id = %s", (rid,)).fetchone()[0]
        linked, moved = conn.execute(
            """select count(*) filter (where gold_run_id = %s),
                      count(*) filter (where moved_by_gold_run_id = %s and gold_run_id is distinct from %s)
               from silver_products_gold_product
               where gold_run_id = %s or moved_by_gold_run_id = %s""", (rid, rid, rid, rid, rid)).fetchone()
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


@contextmanager
def manual_run(kind: str, enabled: bool = True, source: str = "manual"):
    """A silver or gold build started by hand: open a run of its own
    (source manual) so its records carry an id and the Runs page shows it,
    and close it with the outcome. Under a run already (the scheduler,
    new_listings) or when not enabled (a dry run) it does nothing. A gold
    sync for one chain (chain_pipeline.py) passes source "chain_sync": the
    API scheduler counts only its own runs when it decides whether today's
    gold job has run."""
    if not enabled or run_id(kind):
        yield None
        return
    rid = _open_manual(kind, source)
    status, code = "ok", 0
    try:
        yield rid
    except SystemExit as e:
        code = e.code if isinstance(e.code, int) else (0 if e.code is None else 1)
        status = "ok" if code == 0 else ("quota" if kind == "silver" and "quota" in str(e.code) else "failed")
        raise
    except BaseException:
        status, code = "failed", 1
        raise
    finally:
        if rid:
            _close_manual(kind, rid, status, code)


@_safe
def _open_manual(kind: str, source: str = "manual") -> str:
    with db.connect() as conn:
        if kind == "silver":
            rid = conn.execute("insert into silver_runs (day, source) values (current_date, %s) returning id", (source,)).fetchone()[0]
        else:
            rid = conn.execute("insert into gold_runs (source) values (%s) returning id", (source,)).fetchone()[0]
    os.environ[f"SMETKA_{kind.upper()}_RUN_ID"] = str(rid)
    return str(rid)


@_safe
def _close_manual(kind: str, rid: str, status: str, code: int) -> None:
    os.environ.pop(f"SMETKA_{kind.upper()}_RUN_ID", None)
    with db.connect() as conn:
        if kind == "silver":
            conn.execute("""update silver_runs set finished_at = now(), status = %s,
                              silver_created = (select count(*) from silver_products where silver_run_id = %s)
                            where id = %s""", (status, rid, rid))
        else:
            conn.execute("""update gold_runs set finished_at = now(), status = %s, exit_code = %s,
                              gold_created = (select count(*) from gold_products where gold_run_id = %s),
                              silver_linked = (select count(*) from silver_products_gold_product where gold_run_id = %s),
                              silver_moved = (select count(*) from silver_products_gold_product
                                              where moved_by_gold_run_id = %s and gold_run_id is distinct from %s)
                            where id = %s""", (status, code, rid, rid, rid, rid, rid))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "gold-step" and len(sys.argv) == 3:
        gold_step(sys.argv[2])
    elif cmd == "gold-finish":
        gold_finish("--sync-aborted" in sys.argv)
    else:
        raise SystemExit(__doc__)
