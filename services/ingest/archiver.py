#!/usr/bin/env python3
"""
Daily price-list archiver.

Fetches raw price-list files from every chain and stores them content-addressed
(by sha256), with a per-run manifest recording what was fetched. No parsing --
parsers change, the archive must not. See parse.py (Phase 1, not yet built) for
the blob -> price_observation step.

Layout:
    archive/blobs/ab/cd/abcdef...          the file, stored once ever
    archive/manifests/2026-08-28.json      what was fetched today, and which blob it is

Identical files across days cost nothing: only the manifest entry is new.

Run:
    uv sync
    uv run archiver.py               # all chains
    uv run archiver.py zito dim      # just these — merges into today's
                                       # existing manifest, doesn't replace it

Cron (mandate says prices updated by 10:00):
    35 10 * * *  cd /opt/smetka/services/ingest && uv run archiver.py >> archive.log 2>&1
"""

import concurrent.futures
import hashlib
import json
import os
import sys
import time
from datetime import date, datetime, timezone
from pathlib import Path

import httpx

from adapters import dim, kam, kipper, ramstore, spar, stokomak, vero, zito, zurmarket

ROOT = Path(os.environ.get("ARCHIVE_ROOT", "../../data/archive"))
BLOBS = ROOT / "blobs"
MANIFESTS = ROOT / "manifests"
TODAY = date.today()

DELAY = 1.0  # seconds between requests, per chain
TIMEOUT = 60
RETRIES = 3
UA = "smetka-archiver/0.1 (+https://smetka.mk; contact@smetka.mk)"

# One adapter per chain, each exposing discover(client) -> [(label, url), ...].
# Add a module to adapters/ then register it here — nothing else changes.
CHAINS = {
    "vero": vero.discover,
    "kam": kam.discover,
    "ramstore": ramstore.discover,
    "kipper": kipper.discover,
    "stokomak": stokomak.discover,
    "zito": zito.discover,
    "zurmarket": zurmarket.discover,
    "dim": dim.discover,
    # Spar is a REAL separate chain — spar.mk fully redirects to dim.mk in
    # a browser, but that's only true of the marketing site; the actual
    # product/price data lives on a completely different, live API
    # (api.prod.spar.mk), confirmed 2026-09-01 (see adapters/spar.py's own
    # module docstring for the full story, including how the earlier false
    # "no separate chain needed" comment used to sit right here). Verified
    # live on a single-store slice (discover() -> real target list, a real
    # page fetched and parsed correctly, YUSCII decoding and the
    # availability filter both confirmed working) before enabling here —
    # 8,648 total requests for a full 58-store archive, the largest chain
    # in this pipeline (previous largest: Zito, ~4,482).
    "spar": spar.discover,
    # "tinex": tinex.discover,
    # "kitgo": kitgo.discover,
}


def store_blob(content: bytes) -> str:
    digest = hashlib.sha256(content).hexdigest()
    path = BLOBS / digest[:2] / digest[2:4] / digest
    if not path.exists():  # already archived = skip
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
    return digest


def fetch(client: httpx.Client, url: str, post_data: dict | None = None) -> bytes:
    last: Exception | None = None
    for attempt in range(RETRIES):
        try:
            r = client.post(url, data=post_data) if post_data else client.get(url)
            r.raise_for_status()
            return r.content
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2**attempt)
    raise last  # type: ignore[misc]


def archive_chain(name: str, discover) -> tuple[str, dict]:
    """One chain's full discover+fetch loop, own httpx.Client. Runs inside a
    worker thread — see run()'s docstring note on why this is per-chain
    parallel but still per-request serial within a chain."""
    entry: dict = {"files": [], "errors": [], "new_blobs": 0}
    with httpx.Client(
        headers={"User-Agent": UA}, timeout=TIMEOUT, follow_redirects=True
    ) as client:
        try:
            targets = discover(client)
        except Exception as e:  # noqa: BLE001
            entry["errors"].append(f"discovery failed: {e}")
            return name, entry

        for label, url, *rest in targets:
            post_data = rest[0] if rest else None
            try:
                content = fetch(client, url, post_data)
                digest = hashlib.sha256(content).hexdigest()
                existed = (BLOBS / digest[:2] / digest[2:4] / digest).exists()
                store_blob(content)
                entry["files"].append(
                    {"label": label, "url": url, "sha256": digest, "bytes": len(content)}
                )
                if not existed:
                    entry["new_blobs"] += 1
            except Exception as e:  # noqa: BLE001
                entry["errors"].append({"url": url, "error": str(e)})
            time.sleep(DELAY)

    return name, entry


def run(chains: list[str] | None = None) -> None:
    """Chains run concurrently (one thread + one httpx.Client each); within
    a chain, requests stay fully serial with DELAY between them, same as
    before. This was originally one client looping over all 5 chains
    back-to-back — harmless per-site politeness, but it meant chain 5
    (Stokomak, ~2,232 requests) never started until chains 1-4 fully
    finished, and the whole run's wall-clock time was just the SUM of all
    5 chains' request counts x DELAY (~3,000 requests x ~1.3-1.5s ->
    65-75 minutes, confirmed live). Since DELAY only needs to hold within a
    single chain hitting a single site, running chains in parallel doesn't
    change the request rate any one site sees — it just stops chain N+1
    waiting on chain N. Wall-clock time becomes roughly the SLOWEST single
    chain (Stokomak) instead of the sum of all five.

    `chains` optionally restricts this run to a subset (e.g. testing a
    newly-added chain without re-archiving everything). **The manifest is
    merged with today's existing one, not overwritten** — a full run
    earlier today followed by a scoped re-run must not erase the earlier
    chains' manifest entries (the blobs themselves are always safe,
    content-addressed, but the manifest is the only record of "this chain
    was archived today" that parse.py reads)."""
    BLOBS.mkdir(parents=True, exist_ok=True)
    MANIFESTS.mkdir(parents=True, exist_ok=True)

    manifest_path = MANIFESTS / f"{TODAY}.json"
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text())
        manifest.setdefault("chains", {})
    else:
        manifest = {
            "date": TODAY.isoformat(),
            "started_at": datetime.now(timezone.utc).isoformat(),
            "chains": {},
        }
    failures = []

    selected = {name: fn for name, fn in CHAINS.items() if not chains or name in chains}
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(selected)) as pool:
        futures = [pool.submit(archive_chain, name, discover) for name, discover in selected.items()]
        # print() from the main thread only, as each chain finishes — avoids
        # interleaved output from 5 threads printing at once
        for future in concurrent.futures.as_completed(futures):
            name, entry = future.result()
            manifest["chains"][name] = entry
            if not entry["files"]:
                # discovery failures append a str to entry["errors"] (fetch
                # failures append a dict) — surface that specific message in
                # the alert rather than a generic "fetched 0 files", same as
                # before this was split into a separate worker function
                if entry["errors"] and isinstance(entry["errors"][0], str):
                    failures.append(f"{name}: {entry['errors'][0]}")
                else:
                    failures.append(f"{name}: fetched 0 files")
            print(
                f"{name}: {len(entry['files'])} files, "
                f"{entry['new_blobs']} new, {len(entry['errors'])} errors"
            )

    manifest["finished_at"] = datetime.now(timezone.utc).isoformat()
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2))

    if failures:
        # wire this to email / Telegram / whatever you actually read
        print("ALERT:\n" + "\n".join(failures), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    # uv run archiver.py             all chains
    # uv run archiver.py zito dim    just these — merges into today's
    #                                 existing manifest rather than
    #                                 replacing it, see run()'s docstring
    run(sys.argv[1:] or None)
