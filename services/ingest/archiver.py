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
    archive/packs/2026-08-28/<chain>.tar.zst   older days' blobs (pack_archive.py)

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
import fcntl
import hashlib
import json
import os
import re
import ssl
import sys
import threading
import time
from datetime import date, datetime, timezone
from pathlib import Path

import httpx

from adapters import amaro, atanasovski, coslovemetics, dim, dm_mk, eurofarm, kam, kipper, montenegro, ramstore, spar, stokomak, tinex, viola, vero, zegin, zito, zurmarket
import pack_archive
import run_log

ROOT = Path(os.environ.get("ARCHIVE_ROOT", "../../data/archive"))
BLOBS = ROOT / "blobs"
MANIFESTS = ROOT / "manifests"
TODAY = date.today()

DELAY = 1.0  # seconds between requests, per chain
TIMEOUT = 60
TIMEOUTS = {"tinex": 300, "stokomak": 180, "zito": 180, "viola": 180}  # proverkanaceni.mk slow since its cert lapsed (2026-12-01)
RETRIES = 3
# 429/503 ("too many requests", "overloaded"): wait Retry-After or back off
# 5, 10, 20, 40 s, pausing every worker of the chain meanwhile
THROTTLE_RETRIES = 4
THROTTLE_BACKOFF = 5.0
# Chains whose site rate-limits with a 403 and lets us back in minutes later:
# ceni.tinex.mk blocked pages 20-40 and 56-77 of 84 on its first run, one
# request at a time (2026-11-15). Their 403 is a throttle with this base
# backoff (60, 120, 240, 480 s), and DELAYS keeps their requests further apart.
THROTTLE_403 = {"tinex": 60.0}
DELAYS = {"tinex": 20.0}
# parallel workers per chain, each keeping DELAY between its own requests.
# Chains on one server share it: Zito, Stokomak and Viola are all
# proverkanaceni.mk, Dim and Zur both ceni.zur.mk. Spar's API answers in
# ~0.2 s, so 4 workers take it from ~2.7 h to ~40 min (2026-11-03).
WORKERS = {"spar": 4, "zito": 2, "stokomak": 2, "viola": 2, "amaro": 2, "zurmarket": 2, "dim": 2, "vero": 2, "kipper": 2}
UA = "smetka-archiver/0.1 (+https://smetka.mk; contact@smetka.mk)"

# proverkanaceni.mk let its Let's Encrypt certificate expire on 2026-11-30 and
# serves it still. For these chains only, and only until EXPIRED_CERT_UNTIL,
# the certificate's dates are not checked; its chain of trust and hostname
# still are, so a wrong or self-signed certificate is refused as before.
# Delete this (and the verify= below) once the site renews.
EXPIRED_CERT_CHAINS = {"stokomak", "zito", "viola"}

# A 200 that fails its chain's check here is retried like a network error and
# never archived. proverkanaceni.mk now and then sends a page with no price
# table at all; archived, it failed the chain's whole parse. A store with no
# items still gets the table (header plus "од 0 артикли"), so this can't
# reject a real empty store.
_HAS_TABLE = lambda body: b"</table>" in body  # noqa: E731
COMPLETE = {"stokomak": _HAS_TABLE, "zito": _HAS_TABLE, "viola": _HAS_TABLE,
            # or a page of the web shop's JSON (adapters/amaro.py, the backup)
            "amaro": lambda body: _HAS_TABLE(body) or body.lstrip().startswith(b"[")}
EXPIRED_CERT_UNTIL = date(2026, 12, 15)
_X509_V_FLAG_NO_CHECK_TIME = 0x200000  # OpenSSL flag; Python's ssl doesn't name it


def tls_verify(name: str, today: date | None = None) -> "ssl.SSLContext | bool":
    """httpx `verify` for one chain: True, or for EXPIRED_CERT_CHAINS until
    EXPIRED_CERT_UNTIL a context that skips only the certificate's dates."""
    if name not in EXPIRED_CERT_CHAINS or (today or date.today()) > EXPIRED_CERT_UNTIL:
        return True
    import certifi
    ctx = ssl.create_default_context(cafile=certifi.where())
    ctx.verify_flags |= _X509_V_FLAG_NO_CHECK_TIME
    return ctx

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
    # Viola (pharmacy chain) — a third chain on the proverkanaceni.mk
    # platform (see adapters/viola.py), found via its own site's
    # "Проверка на цени" link, confirmed live 2026-09-18. 19 stores.
    "viola": viola.discover,
    # Amaro — a fourth chain on the proverkanaceni.mk platform (see
    # adapters/amaro.py), confirmed live 2026-11-12. 8 stores. Its web shop
    # is the backup while the price list is down.
    "amaro": amaro.discover,
    # ceni.tinex.mk, proverkanaceni.mk software, every store (adapters/tinex.py)
    "tinex": tinex.discover,
    # Zegin (pharmacy chain) — per-branch PDF price lists on a Drupal
    # site, confirmed live 2026-09-18 (see adapters/zegin.py's module
    # docstring). 78 real branches.
    "zegin": zegin.discover,
    # Eurofarm (pharmacy chain) — a single online-storefront JSON API,
    # captured as one synthetic "online" store rather than per-branch
    # data (the real retail site has no discoverable per-branch price
    # disclosure) — see adapters/eurofarm.py's module docstring, and the
    # user's own explicit decision to build it this way. 24 pages, 2,344
    # real products, confirmed live 2026-09-18.
    "eurofarm": eurofarm.discover,
    # Coslovemetics (K-beauty, 4 Skopje shops, one list): the WooCommerce Store API
    # for prices plus the legal /cenovnik/ pages, ~70 requests (adapters/coslovemetics.py)
    "coslovemetics": coslovemetics.discover,
    # dm.mk (German drugstore chain) — a Publitas image-only flipbook,
    # OCR-parsed locally (pytesseract, no LLM) rather than through a
    # normal machine-readable format — see parsers/dm_mk.py's module
    # docstring for the full mechanism and real OCR quirks found live.
    # 233 pages across 14 categories, captured as one synthetic
    # "national" store (dm's own page states prices apply uniformly
    # across every store in Macedonia).
    "dm_mk": dm_mk.discover,
    # Месара Атанасовски (butcher shop chain) — one company-wide price list
    # in a live Google Sheet (the homepage's "Ценовник" button), fetched as
    # that sheet's PDF export and captured as one synthetic "company" store.
    # Sheet link and PDF export verified live 2026-10-06 (207 items) — see
    # adapters/atanasovski.py for why discover() prefers the sheet link.
    "atanasovski": atanasovski.discover,
    # Montenegro (Gostivar markets): JSON API at ceni.montenegrofoods.mk,
    # one request per store, barcodes in every row (adapters/montenegro.py).
    "montenegro": montenegro.discover,
    # Reptil waits for the user's decision on consent (adapters/reptil.py);
    # then register it here, in parse.PARSERS and in seed_stores.py.
    # "reptil": reptil.discover,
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


class Throttle:
    """One per chain: a 429/503 from any worker pauses them all."""

    def __init__(self, backoff_403: float | None = None) -> None:
        self._lock = threading.Lock()
        self._until = 0.0
        self.backoff_403 = backoff_403  # set: a 403 is a throttle, not a refusal

    def wait(self) -> None:
        while (left := self._until - time.monotonic()) > 0:
            time.sleep(left)

    def pause(self, seconds: float) -> None:
        with self._lock:
            self._until = max(self._until, time.monotonic() + seconds)


def _retry_after(r: httpx.Response, attempt: int) -> float:
    try:
        return min(float(r.headers.get("retry-after", "")), 300.0)
    except ValueError:
        return THROTTLE_BACKOFF * 2**attempt


class IncompletePage(Exception):
    pass


def fetch(client: httpx.Client, url: str, post_data: dict | None = None, throttle: Throttle | None = None,
          complete=None) -> bytes:
    throttle = throttle or Throttle()
    last: Exception | None = None
    errors = throttled = 0
    while errors < RETRIES:
        throttle.wait()
        try:
            r = client.post(url, data=post_data) if post_data else client.get(url)
            if r.status_code == 403 and throttle.backoff_403 and throttled < THROTTLE_RETRIES:
                throttle.pause(throttle.backoff_403 * 2**throttled)
                throttled += 1
                continue
            if r.status_code in (429, 503) and throttled < THROTTLE_RETRIES:
                throttle.pause(_retry_after(r, throttled))
                throttled += 1
                continue
            r.raise_for_status()
            if complete is not None and not complete(r.content):
                raise IncompletePage(f"incomplete page ({len(r.content)} bytes)")
            return r.content
        except Exception as e:  # noqa: BLE001
            last = e
            errors += 1
            time.sleep(2**errors)
    raise last  # type: ignore[misc]


def fetch_all(client: httpx.Client, targets: list, workers: int = 1, delay: float = 0.0,
              backoff_403: float | None = None, on_done=None, complete=None) -> list[tuple[bytes | None, Exception | None]]:
    """Fetches targets with `workers` threads, each waiting `delay` between
    its requests; results come back in the targets' order. `on_done(target,
    ok)` is called (from the fetching thread) as each target finishes."""
    throttle = Throttle(backoff_403)

    def one(target) -> tuple[bytes | None, Exception | None]:
        _label, url, *rest = target
        result: tuple[bytes | None, Exception | None]
        try:
            result = fetch(client, url, rest[0] if rest else None, throttle, complete), None
        except Exception as e:  # noqa: BLE001
            result = None, e
        if on_done is not None:
            on_done(target, result[1] is None)
        time.sleep(delay)
        return result

    if workers <= 1:
        return [one(t) for t in targets]
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(one, targets))


_STORE_LABEL_RE = re.compile(r"(?:^|&)store=([^&\s]+)")


def label_store(label: str) -> str | None:
    """The store external_id a target label names ("store=12&page=3",
    KAM's "store=73 (Радовиш)"), or None (index pages, store lists, dm's text)."""
    m = _STORE_LABEL_RE.search(label)
    return m.group(1) if m else None


class StoreProgress:
    """Per store [done, total, failed] pages while a chain downloads, saved to
    ingest_run_chains.archive_progress at most every PROGRESS_EVERY seconds."""

    def __init__(self, name: str, targets: list) -> None:
        self.name = name
        self.counts: dict[str, list[int]] = {}
        for label, *_ in targets:
            if (store := label_store(label)) is not None:
                self.counts.setdefault(store, [0, 0, 0])[1] += 1
        self._lock = threading.Lock()
        self._saved = 0.0
        self.save(force=True)

    def done(self, target, ok: bool) -> None:
        store = label_store(target[0])
        if store is None:
            return
        with self._lock:
            c = self.counts[store]
            c[0 if ok else 2] += 1
        self.save()

    def save(self, force: bool = False) -> None:
        with self._lock:
            if not self.counts or (not force and time.monotonic() - self._saved < PROGRESS_EVERY):
                return
            self._saved = time.monotonic()
            snapshot = {k: list(v) for k, v in self.counts.items()}
        run_log.chain_archive_progress(self.name, snapshot)


PROGRESS_EVERY = 15.0


def archive_chain(name: str, discover) -> tuple[str, dict]:
    """One chain's full discover+fetch loop, own httpx.Client. Runs inside a
    worker thread; within the chain WORKERS[name] threads fetch in parallel
    (default 1 = serial), each keeping DELAY between its own requests."""
    entry: dict = {"files": [], "errors": [], "new_blobs": 0}
    with httpx.Client(
        headers={"User-Agent": UA}, timeout=TIMEOUTS.get(name, TIMEOUT), follow_redirects=True,
        verify=tls_verify(name),
        limits=httpx.Limits(max_connections=max(10, WORKERS.get(name, 1) * 2)),
    ) as client:
        try:
            targets = discover(client)
        except Exception as e:  # noqa: BLE001
            entry["errors"].append(f"discovery failed: {e}")
            return name, entry

        progress = StoreProgress(name, targets)
        results = fetch_all(client, targets, WORKERS.get(name, 1), DELAYS.get(name, DELAY), THROTTLE_403.get(name),
                            on_done=progress.done, complete=COMPLETE.get(name))
        progress.save(force=True)
        for (label, url, *_), (content, error) in zip(targets, results):
            if error is not None:
                entry["errors"].append({"url": url, "error": str(error)})
                continue
            digest = hashlib.sha256(content).hexdigest()
            existed = pack_archive.has_blob(digest, ROOT)
            store_blob(content)
            entry["files"].append({"label": label, "url": url, "sha256": digest, "bytes": len(content)})
            if not existed:
                entry["new_blobs"] += 1

    return name, entry


def _merge_manifest(manifest_path: Path, entries: dict[str, dict]) -> None:
    """Merges `entries` into today's manifest under the flock (see run())."""
    lock_path = MANIFESTS / f"{TODAY}.lock"
    with open(lock_path, "w") as lock_file:
        fcntl.flock(lock_file, fcntl.LOCK_EX)
        try:
            if manifest_path.exists():
                manifest = json.loads(manifest_path.read_text())
                manifest.setdefault("chains", {})
            else:
                manifest = {
                    "date": TODAY.isoformat(),
                    "started_at": datetime.now(timezone.utc).isoformat(),
                    "chains": {},
                }
            manifest["chains"].update(entries)
            manifest["finished_at"] = datetime.now(timezone.utc).isoformat()
            manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
        finally:
            fcntl.flock(lock_file, fcntl.LOCK_UN)


def run(chains: list[str] | None = None, on_chain_done=None) -> None:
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
    was archived today" that parse.py reads).

    **The merge itself is lock-protected against CONCURRENT archiver.py
    processes, not just sequential re-runs** — a real bug found live
    2026-09-18: this used to read the manifest once at process start,
    keep it in memory for the whole run, and write it back once at the
    end. Two archiver.py invocations for different chain subsets running
    at the same time (nothing here ever documented that as unsupported —
    only the midnight-spanning case was) raced on that read-modify-write:
    the longer-running one's stale in-memory copy silently overwrote
    whatever the shorter one had already written, losing its chain's
    entry entirely (confirmed live: a scoped re-run for one chain
    vanished from the manifest after a ~50-minute concurrent run for
    other chains finished and did its own final write). Fixed by only
    collecting THIS run's own chain results in memory, then re-reading
    the manifest fresh under an `flock` exclusive lock immediately before
    merging and writing — the lock is only held for that brief
    read-merge-write, not the whole archive run, so concurrent chain
    subsets no longer need to avoid overlapping in time.

    Each chain's entry is merged as soon as that chain finishes, then
    `on_chain_done(name)` is called (from the main thread), so run_daily.py
    parses a chain without waiting for the slowest one (Zito: ~4,450
    files)."""
    BLOBS.mkdir(parents=True, exist_ok=True)
    MANIFESTS.mkdir(parents=True, exist_ok=True)

    manifest_path = MANIFESTS / f"{TODAY}.json"
    failures = []
    own_entries: dict[str, dict] = {}

    selected = {name: fn for name, fn in CHAINS.items() if not chains or name in chains}
    for name in selected:
        run_log.chain_archive(name, "running")
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(selected)) as pool:
        futures = [pool.submit(archive_chain, name, discover) for name, discover in selected.items()]
        # print() from the main thread only, as each chain finishes — avoids
        # interleaved output from 5 threads printing at once
        for future in concurrent.futures.as_completed(futures):
            name, entry = future.result()
            own_entries[name] = entry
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
            run_log.chain_archive(name, "ok" if entry["files"] else "failed", files=len(entry["files"]),
                                  new_files=entry["new_blobs"],
                                  error=None if entry["files"] else failures[-1].split(": ", 1)[1])
            # this chain's files are in today's manifest now, so the caller
            # can parse it while the slower chains are still downloading
            _merge_manifest(manifest_path, {name: entry})
            if on_chain_done is not None:
                on_chain_done(name)

    _merge_manifest(manifest_path, own_entries)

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
