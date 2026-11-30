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
chain (a manual catch-up run).

This is what the scheduler calls (services/api's IngestSchedulerModule,
11:00 daily), not archiver.py alone:
    uv run run_daily.py [--all] [--no-silver]
"""

import queue
import sys
import threading
import traceback

import archiver
import chain_pipeline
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


if __name__ == "__main__":
    # `run_daily.py tinex zito`: only those chains (the admin's "Ingest now",
    # probed chains included); `--all`: every chain; neither: the chains
    # poll_daily.py doesn't cover
    named = [a for a in sys.argv[1:] if not a.startswith("--")]
    unknown = [c for c in named if c not in archiver.CHAINS]
    if unknown:
        raise SystemExit(f"unknown chain(s): {', '.join(unknown)}")
    run(named or (None if "--all" in sys.argv else [c for c in archiver.CHAINS if c not in freshness.PROBES]),
        silver="--no-silver" not in sys.argv)
