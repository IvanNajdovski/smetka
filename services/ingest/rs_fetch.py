#!/usr/bin/env python3
"""
Pull Serbian retail price lists from data.gov.rs (a real open-data portal,
uData-based — a bulk pull, not a scrape, unlike the MK side's per-chain
scraping in archiver.py).

Verified live 2026-08-29: all 29 org slugs below resolve, 28 have real
datasets (dm-drogerie-markt was registered with zero that day — confirmed
live, watch it). **Update 2026-09-01: dm-drogerie-markt now publishes real
data too** (16,055 rows ingested) — all 29 orgs have real datasets as of
this date. A drugstore chain (health/beauty/baby items), not a
prescription pharmacy — no genuine pharmacy/medicine-chain data exists
anywhere in this org list, that angle was never explored for RS the way
services/ingest/CLAUDE.md's root-level Build order section flags it as a
real, separate, not-yet-investigated area for MK (Zegin/Aptekieurofarm/
dm.mk).
Downloaded IDEA Marketi's real price CSV and found two things worth
recording (they contradict assumptions in the original planning brief, so
don't trust that brief's schema claims over this file's own findings):
- **Encoding is UTF-16LE with a BOM**, not UTF-8. Sniff per file — other
  traders may differ, same as the delimiter.
- **Decimal separator is a period** ("289.99"), not a Macedonian-style
  decimal comma.
- **No store/outlet column exists anywhere in the real data.** "Naziv
  trgovca - formata" is a price-list format/tier label ("IDEA MARKETI _
  Cenovnik I0" vs "...Rplus"), not a physical store — RS's portal publishes
  at trader+format granularity, not per-store the way every MK chain does.
  This is why `rs_price_observations` (services/api's schema) has no
  store/outlet FK — there's nothing real to put in it.

Files land in {ARCHIVE_ROOT}/rs/{org-slug}/{date}/{filename}.gz, plus an
index JSON recording where each came from. Re-running skips files already
downloaded (matched on etag/last-modified — this source's own dedup
mechanism, not MK's sha256 content-addressing, since data.gov.rs already
gives us a reliable change signal per resource).

Run:
    uv run rs_fetch.py                 # download everything
    uv run rs_fetch.py --discover      # just list what's there, download nothing
"""

import argparse
import gzip
import json
import os
import re
import time
from datetime import date
from pathlib import Path

import httpx

ROOT = Path(os.environ.get("ARCHIVE_ROOT", "../../data/archive")) / "rs"

API = "https://data.gov.rs/api/1"
TODAY = date.today().isoformat()
DELAY = 1.0
TIMEOUT = 600  # some files are >1 GB, confirmed live (IDEA's alone exceeds 17MB partial / likely much larger in full)
UA = "smetka-archiver/0.1 (+https://smetka.mk; contact@smetka.mk)"

# Confirmed live 2026-08-29 — all resolve. The first nine are the ones that matter.
ORGS = [
    "lidl",
    "delhaize-serbia-doo-beograd",
    "idea-marketi-doo",
    "univerexport-export-import-doo",
    "proizvodno-i-trgovinsko-preduzece-dis-doo-krnjevo",
    "aman-d-o-o",
    "gomex-doo",
    "veropoulos-doo",
    "domaca-trgovina-doo",  # Aroma
    # regional / smaller
    "podunavlje",
    "drustvo-za-proizvodnju-promet-i-usluge-vum-d-o-o",
    "prima-nova-doo",
    "tekijanka-doo-tekija",
    "leon-conditors-doo",
    "bb-trade-doo",
    "beltorg-doo-1",
    "trgovinsko-preduzece-za-promet-na-veliko-i-malo-metalac-proleter-ad-gornji-milanovac",
    "fortuna-market-doo",
    "ros-produkt-servis",
    "qvattro-company",
    "cashandcarry-plus-kula",
    "ad-senta-promet-tp",
    "sumadija-market-d-o-o",
    "europrom-doo",
    "trnava-promet-doo-kragujevac",
    "mikromarket-ns-doo",
    "fitco-doo",
    "medius-d-o-o-nova-pazova",
    "dm-drogerie-markt",  # was empty 2026-08-29, real data confirmed 2026-09-01
    # a real pharmacy chain (BENU), registered but 0 datasets as of
    # 2026-09-01 — same "registered but not publishing yet" state DM was
    # in before it started; kept in the list so it's picked up
    # automatically the moment it goes live, no code change needed then.
    # No other pharmacy chain confirmed on data.gov.rs — search coverage
    # isn't exhaustive (the org-search endpoint missed this one under
    # "apoteka" despite the name containing it, only "benu" found it), so
    # don't treat "not found by search" as proof none exist.
    "apotekarska-ustanova-benu",
]

KEEP = ("csv", "tsv", "xlsx", "xls", "json", "xml")

client = httpx.Client(headers={"User-Agent": UA}, timeout=TIMEOUT, follow_redirects=True)


def datasets_for(slug):
    r = client.get(f"{API}/organizations/{slug}/datasets/", params={"page_size": 50})
    if r.status_code == 404:
        return None
    r.raise_for_status()
    return r.json().get("data", [])


def safe(name):
    return re.sub(r"[^\w.\-]+", "_", name)[:150]


def state_path(slug):
    return ROOT / slug / "_state.json"


def load_state(slug):
    p = state_path(slug)
    return json.loads(p.read_text()) if p.exists() else {}


def save_state(slug, state):
    p = state_path(slug)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(state, indent=2))


def download(url, dest, prev):
    """Stream to dest.gz. Returns 'new' | 'unchanged' | 'error'."""
    headers = {}
    if prev.get("etag"):
        headers["If-None-Match"] = prev["etag"]
    elif prev.get("last_modified"):
        headers["If-Modified-Since"] = prev["last_modified"]

    try:
        with client.stream("GET", url, headers=headers) as r:
            if r.status_code == 304:
                return "unchanged", prev
            r.raise_for_status()
            dest.parent.mkdir(parents=True, exist_ok=True)
            total = 0
            with gzip.open(dest, "wb") as fh:
                for chunk in r.iter_bytes(1 << 20):
                    fh.write(chunk)
                    total += len(chunk)
                    if total % (50 << 20) < (1 << 20):
                        print(f"      {total / 1e6:,.0f} MB", end="\r", flush=True)
            meta = {
                "etag": r.headers.get("etag"),
                "last_modified": r.headers.get("last-modified"),
                "bytes": total,
                "fetched": TODAY,
            }
            print(f"      {total / 1e6:,.1f} MB")
            return "new", meta
    except Exception as e:  # noqa: BLE001
        print(f"      ! {e}")
        return "error", prev


def run(discover_only=False):
    ROOT.mkdir(parents=True, exist_ok=True)
    index, totals = [], {"new": 0, "unchanged": 0, "error": 0, "bytes": 0}

    for slug in ORGS:
        datasets = datasets_for(slug)
        if datasets is None:
            print(f"{slug}: org not found")
            continue
        if not datasets:
            print(f"{slug}: no datasets (registered but not publishing)")
            continue

        state = load_state(slug)
        print(f"\n{slug}")

        for ds in datasets:
            for res in ds.get("resources", []):
                fmt = (res.get("format") or "").lower()
                if fmt not in KEEP:
                    continue
                url = res["url"]
                title = res.get("title") or f"{res['id']}.{fmt}"
                if not title.lower().endswith(f".{fmt}"):
                    title = f"{title}.{fmt}"
                dest = ROOT / slug / TODAY / (safe(title) + ".gz")
                print(f"   {title}  [{res.get('filetype')}]")

                if dest.exists():
                    print("      already have today's copy")
                    continue

                if discover_only:
                    continue

                status, meta = download(url, dest, state.get(url, {}))
                totals[status] = totals.get(status, 0) + 1
                totals["bytes"] += meta.get("bytes", 0) if status == "new" else 0
                state[url] = meta
                index.append(
                    {
                        "org": slug,
                        "dataset": ds.get("slug"),
                        "resource": title,
                        "format": fmt,
                        "filetype": res.get("filetype"),
                        "url": url,
                        "portal_last_modified": res.get("last_modified"),
                        "status": status,
                        "path": str(dest),
                    }
                )
                save_state(slug, state)
                time.sleep(DELAY)

    if not discover_only:
        (ROOT / f"index-{TODAY}.json").write_text(json.dumps(index, ensure_ascii=False, indent=2))
        print(
            f"\nnew: {totals['new']}  unchanged: {totals['unchanged']}  "
            f"errors: {totals['error']}  downloaded: {totals['bytes'] / 1e9:.2f} GB"
        )
        print(f"index -> {ROOT}/index-{TODAY}.json")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--discover", action="store_true", help="list resources without downloading")
    run(ap.parse_args().discover)
