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
    uv run archiver.py

Cron (mandate says prices updated by 10:00):
    35 10 * * *  cd /opt/smetka/services/ingest && uv run archiver.py >> archive.log 2>&1
"""

import hashlib
import json
import os
import sys
import time
from datetime import date, datetime, timezone
from pathlib import Path

import httpx

from adapters import kam, kipper, ramstore, stokomak, vero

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
    # "tinex": tinex.discover,
    # "zito": zito.discover,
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


def run() -> None:
    BLOBS.mkdir(parents=True, exist_ok=True)
    MANIFESTS.mkdir(parents=True, exist_ok=True)

    manifest = {
        "date": TODAY.isoformat(),
        "started_at": datetime.now(timezone.utc).isoformat(),
        "chains": {},
    }
    failures = []

    with httpx.Client(
        headers={"User-Agent": UA}, timeout=TIMEOUT, follow_redirects=True
    ) as client:
        for name, discover in CHAINS.items():
            entry: dict = {"files": [], "errors": [], "new_blobs": 0}
            try:
                targets = discover(client)
            except Exception as e:  # noqa: BLE001
                entry["errors"].append(f"discovery failed: {e}")
                failures.append(f"{name}: discovery failed: {e}")
                manifest["chains"][name] = entry
                continue

            for label, url, *rest in targets:
                post_data = rest[0] if rest else None
                try:
                    content = fetch(client, url, post_data)
                    digest = hashlib.sha256(content).hexdigest()
                    existed = (BLOBS / digest[:2] / digest[2:4] / digest).exists()
                    store_blob(content)
                    entry["files"].append(
                        {
                            "label": label,
                            "url": url,
                            "sha256": digest,
                            "bytes": len(content),
                        }
                    )
                    if not existed:
                        entry["new_blobs"] += 1
                except Exception as e:  # noqa: BLE001
                    entry["errors"].append({"url": url, "error": str(e)})
                time.sleep(DELAY)

            if not entry["files"]:
                failures.append(f"{name}: fetched 0 files")
            manifest["chains"][name] = entry
            print(
                f"{name}: {len(entry['files'])} files, "
                f"{entry['new_blobs']} new, {len(entry['errors'])} errors"
            )

    manifest["finished_at"] = datetime.now(timezone.utc).isoformat()
    (MANIFESTS / f"{TODAY}.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2)
    )

    if failures:
        # wire this to email / Telegram / whatever you actually read
        print("ALERT:\n" + "\n".join(failures), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    run()
