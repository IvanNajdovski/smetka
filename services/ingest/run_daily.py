#!/usr/bin/env python3
"""
The daily MK job, per chain as soon as its download ends: archive ->
reseed stores -> parse today -> silver for new listings -> gold sync
(chain_pipeline.py). The cross-chain gold passes run later, once every
chain is in (run_gold_daily.sh, started by the API scheduler).
new_listings.py gives silver + English names to listings seen for the
first time (free providers, tens of rows a day).

seed_stores.py runs every day, before parse.py: archiver.py discovers a
chain's new stores on its own, but parse.py skips any store not yet in
`stores`, so without a fresh seed a new store's prices would be dropped
until someone re-ran it. It costs a couple of seconds.

Chains with a freshness probe are left to poll_daily.py (every 30 min,
as soon as their list is out); this covers the rest. `--all` takes every
chain (a manual catch-up run). `--missing-only` drops the chains that
already have a parsed list today (the scheduler's catch-up after a restart:
re-parsing a day that exists takes the slow rebuild path, and re-parsing
Zegin, Kipper and dm that way kept the NAS's 4 cores busy for hours on
2026-12-01, taking the site down).

This is what the scheduler calls (services/api's IngestSchedulerModule,
11:00 daily), not archiver.py alone:
    uv run run_daily.py [--all] [--no-silver] [--missing-only] [--except=tinex,...]
`--except` leaves chains out of the default list: the scheduler runs Tinex
(~12.5 h of paced pages) as a job of its own, so it never holds up the
other chains' 11:00 run or the polls queued behind it.
"""

import queue
import sys
import threading
import traceback

import archiver
import chain_pipeline
import db
import freshness
import parse
import seed_stores


def run(chains: list[str] | None, silver: bool = True) -> None:
    """Per chain, as soon as its own download ends: reseed and parse (the
    parse thread), then silver for its new listings and its gold sync (the
    enrich thread, chain_pipeline.after_parse). Each thread takes one chain
    at a time, so DB and CPU load don't stack and a slow silver step never
    holds up the next parse; slower chains keep downloading meanwhile
    (Eurofarm used to wait from 11:01 for Zito's ~4,450 files). A failed
    archive or parse still fails the run, after the rest are done."""
    today = archiver.TODAY
    done: queue.Queue[str | None] = queue.Queue()
    failures: list[str] = []

    parsed: queue.Queue[str | None] = queue.Queue()

    def parse_worker() -> None:
        while (chain := done.get()) is not None:
            try:
                seed_stores.run([chain])
                parse.run(today, today, {chain})
                parsed.put(chain)
            except SystemExit as e:  # parse.run names the failed chain
                failures.append(str(e))
            except Exception:  # noqa: BLE001 — keep parsing the other chains
                traceback.print_exc()
                failures.append(f"{chain}: parse step crashed")
        parsed.put(None)

    def enrich_worker() -> None:
        while (chain := parsed.get()) is not None:
            chain_pipeline.after_parse(chain, today, silver)

    worker = threading.Thread(target=parse_worker, name="parse")
    enricher = threading.Thread(target=enrich_worker, name="enrich")
    worker.start()
    enricher.start()
    archive_failed = None
    try:
        # archiver exits non-zero when a chain fails (a site down): the
        # chains that archived are parsed anyway, then the run fails
        archiver.run(chains, on_chain_done=done.put)
    except SystemExit as e:
        archive_failed = e
    finally:
        done.put(None)
        worker.join()
        enricher.join()
    if archive_failed is not None:
        raise archive_failed
    if failures:
        raise SystemExit("; ".join(failures))


def parsed_today(day) -> set[str]:
    """Chains with at least one store's list for `day` in store_days."""
    with db.connect() as conn:
        rows = conn.execute(
            """select distinct c.slug from store_days sd
               join stores s on s.store_no = sd.store_no join chains c on c.id = s.chain_id
               where sd.day = %s""",
            (day,),
        ).fetchall()
    return {r[0] for r in rows}


def missing_only(chains: list[str], day) -> list[str]:
    """`chains` without a parsed list for `day`."""
    have = parsed_today(day)
    return [c for c in chains if c not in have]


def pick_chains(argv: list[str]) -> list[str]:
    """Named chains, or every chain (`--all`), or those poll_daily.py
    doesn't cover; minus `--except=a,b`."""
    named = [a for a in argv if not a.startswith("--")]
    unknown = [c for c in named if c not in archiver.CHAINS]
    if unknown:
        raise SystemExit(f"unknown chain(s): {', '.join(unknown)}")
    chains = named or (list(archiver.CHAINS) if "--all" in argv else [c for c in archiver.CHAINS if c not in freshness.PROBES])
    excluded = {c for a in argv if a.startswith("--except=") for c in a.split("=", 1)[1].split(",") if c}
    return [c for c in chains if c not in excluded]


if __name__ == "__main__":
    # `run_daily.py tinex zito`: only those chains (the admin's "Ingest now",
    # probed chains included); `--all`: every chain; neither: the chains
    # poll_daily.py doesn't cover
    chains = pick_chains(sys.argv[1:])
    if not chains:
        print("no chains left after --except")
        raise SystemExit(0)
    if "--missing-only" in sys.argv:
        skipped = set(chains)
        chains = missing_only(chains, archiver.TODAY)
        skipped -= set(chains)
        if skipped:
            print(f"already parsed today, skipped: {', '.join(sorted(skipped))}")
        if not chains:
            # archiver.run(None or []) would take every chain
            print("nothing missing today")
            raise SystemExit(0)
    run(chains, silver="--no-silver" not in sys.argv)
