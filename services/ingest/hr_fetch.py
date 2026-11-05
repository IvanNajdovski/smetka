#!/usr/bin/env python3
"""
Pull Croatian retail price lists — same "Israeli model" per-store daily
price-list mandate MK's own law uses (NN 75/2025, "Odluka o objavi
cjenika...", effective 2026-05-15), but published per-chain on each
retailer's own site (no central portal the way RS's data.gov.rs is) — so
this is structurally closer to MK's archiver.py (per-chain scraping) than
rs_fetch.py (one bulk API), just against much cleaner source files.

Confirmed live 2026-09-03 against real Konzum/Lidl HR/dm.hr data:

**Konzum** — https://www.konzum.hr/cjenici, one CSV per store, listed
directly on the page (no JS needed), paginated 50/page. All entries on a
given day are that day's date only (confirmed: page 1-4 were entirely
03.09.2026, page 5 empty) — so discovery just pages forward until an empty
page, a handful of requests, not the "probe for hours" mistake
services/ingest/CLAUDE.md already documents for Stokomak. 188 stores as of
today. Download: `/cjenici/download?title={url-encoded filename}`,
UTF-8 CSV.

**Lidl HR** — https://tvrtka.lidl.hr/cijene, ALL ~30 days of history on
ONE page (no pagination at all) — one ZIP per day, filename pattern
settled to `Popis_cijena_po_trgovinama_na_dan_DD_MM_YYYY.zip` for recent
dates (older entries used inconsistent names — "Cijene_14.07.zip", "cijene
za 16.07.zip" — not relied on here, only the current stable pattern is
matched for daily automation). Each day's ZIP contains a SECOND nested ZIP
(`Cjenik za DD.MM.YYYY.zip`) which then contains one CSV per store (116
stores confirmed). CSV encoding is **Windows-1250** (cp1250), not UTF-8 —
confirmed live via chardet + manual round-trip (ŠIFRA/KOLIČINA render
correctly under cp1250, garble under UTF-8/ISO-8859-2/windows-1252).

**dm.hr** — single NATIONAL price list (dm's own prices are uniform across
every store, confirmed on their own promo page), one XLSX, not CSV/XML
(dm isn't actually in the law's mandated retailer categories — supermarket/
hipermarket/discount/Cash&Carry — dm publishes voluntarily). Real blob URL
confirmed live: `content.services.dmtech.com/rootpage-dm-shop-hr-hr/
resource/blob/{id}/{hash}/{filename}.xlsx`. **Known gap, not solved**:
dm.hr's own page (`dm.hr/novo/promocije/nove-oznake-cijena-i-vazeci-cjenik-
u-dm-u-2906632`) is a pure client-side SPA shell — confirmed live the raw
HTTP response has zero price-list content, and a captured network trace
during page load showed no XHR/API call carrying the link either (only
static asset requests). The CMS behind it does serve the article as plain
content (`?json`, found 2026-11-05), links included: `dm_discover()` takes
the highest-numbered "cijenik-N" from it. This file
takes it as a `--dm-url` override instead of auto-discovering it; fixing
that for real automation needs either a headless browser (a new class of
dependency this codebase has avoided everywhere else) or reverse-engineering
the actual CMS API dm's frontend calls — deferred, not attempted here.

All three confirmed to include real `brand` AND `barcode` on the vast
majority of rows — unlike RS (barcode real, brand often a placeholder like
Lidl RS's literal "Brend") and MK (neither field exists in the source at
all). See services/api/src/modules/database/schema.ts's
hr_price_observations comment for why this data still lands in its own
flat table rather than reusing MK's chains/stores/products schema.

Files land in {ARCHIVE_ROOT}/hr/{chain}/{date}/{filename} — same
archive-then-parse separation as the rest of this codebase (see
parse_hr.py). Re-running skips files already downloaded.

Run:
    uv run hr_fetch.py                          # konzum + lidl_hr, today
    uv run hr_fetch.py --chains konzum           # just one chain
    uv run hr_fetch.py --chains dm_hr           # dm.hr's newest list, found via its CMS
    uv run hr_fetch.py --dm-url "https://content.services.dmtech.com/.../data.xlsx"
"""

import argparse
import os
import re
import time
from datetime import date
from pathlib import Path
from urllib.parse import unquote

import httpx
from bs4 import BeautifulSoup

ROOT = Path(os.environ.get("ARCHIVE_ROOT", "../../data/archive")) / "hr"
TODAY = date.today()
DELAY = 1.0
TIMEOUT = 120
RETRIES = 3
UA = "smetka-archiver/0.1 (+https://smetka.mk; contact@smetka.mk)"

KONZUM_BASE = "https://www.konzum.hr"
LIDL_PAGE = "https://tvrtka.lidl.hr/cijene"


def fetch(client: httpx.Client, url: str) -> bytes:
    last: Exception | None = None
    for attempt in range(RETRIES):
        try:
            r = client.get(url)
            r.raise_for_status()
            return r.content
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2**attempt)
    raise last  # type: ignore[misc]


def save(chain: str, day: date, filename: str, content: bytes) -> Path:
    path = ROOT / chain / day.isoformat() / filename
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
    return path


_KONZUM_DATE_RE = re.compile(r",(\d{2}\.\d{2}\.\d{4}),")


def konzum_discover(client: httpx.Client, only_date: date | None = None) -> list[tuple[str, str]]:
    """Pages forward through /cjenici?page=N until an empty page — confirmed
    live 03.09.2026 this is only 4-5 pages (188 stores), not the
    "probe forever" shape Stokomak's first cut hit; each page is entirely
    one date, so filtering by only_date just skips whole pages."""
    targets: list[tuple[str, str]] = []
    page = 1
    while True:
        url = f"{KONZUM_BASE}/cjenici" if page == 1 else f"{KONZUM_BASE}/cjenici?page={page}"
        html = fetch(client, url).decode("utf-8")
        soup = BeautifulSoup(html, "lxml")
        links = soup.select('a[href^="/cjenici/download"]')
        seen_hrefs = {a["href"] for a in links}
        if not seen_hrefs:
            break
        for href in seen_hrefs:
            title = unquote(href.split("title=", 1)[1])
            m = _KONZUM_DATE_RE.search(title)
            if only_date and m:
                d, mo, y = m.group(1).split(".")
                if date(int(y), int(mo), int(d)) != only_date:
                    continue
            targets.append((title, f"{KONZUM_BASE}{href}"))
        page += 1
        time.sleep(DELAY)
    return targets


def konzum_run(client: httpx.Client, only_date: date | None) -> dict:
    entry = {"files": [], "errors": []}
    for title, url in konzum_discover(client, only_date):
        try:
            content = fetch(client, url)
            save("konzum", only_date or TODAY, title, content)
            entry["files"].append(title)
        except Exception as e:  # noqa: BLE001
            entry["errors"].append({"url": url, "error": str(e)})
        time.sleep(DELAY)
    return entry


_LIDL_STABLE_RE = re.compile(
    r"Popis_cijena_po_trgovinama_na_dan_(\d{2})_(\d{2})_(\d{4})\.zip", re.IGNORECASE
)


def lidl_discover(client: httpx.Client, only_date: date | None = None) -> list[tuple[str, str, date]]:
    """All history is on one page, no pagination — only entries matching
    the current stable filename pattern are considered (see module
    docstring: older entries used inconsistent names not worth parsing for
    daily automation)."""
    html = fetch(client, LIDL_PAGE).decode("utf-8")
    soup = BeautifulSoup(html, "lxml")
    targets = []
    for a in soup.select('a[href*="content/download"]'):
        href = a["href"]
        m = _LIDL_STABLE_RE.search(href)
        if not m:
            continue
        d, mo, y = m.groups()
        file_date = date(int(y), int(mo), int(d))
        if only_date and file_date != only_date:
            continue
        targets.append((href.rsplit("/", 1)[-1], href, file_date))
    return targets


def lidl_run(client: httpx.Client, only_date: date | None) -> dict:
    entry = {"files": [], "errors": []}
    for filename, url, file_date in lidl_discover(client, only_date):
        try:
            content = fetch(client, url)
            save("lidl_hr", file_date, filename, content)
            entry["files"].append(filename)
        except Exception as e:  # noqa: BLE001
            entry["errors"].append({"url": url, "error": str(e)})
        time.sleep(DELAY)
    return entry


# dm.hr's page is a client-rendered SPA, but the CMS behind it serves the
# same article as plain content (found 2026-11-05): its links to the
# numbered price lists ("vlada-oznacavanje-cijena-cijenik-540-data.xlsx")
# are in the response; the highest number is the current one
DM_CMS = ("https://content.services.dmtech.com/rootpage-dm-shop-hr-hr/novo/promocije/"
          "nove-oznake-cijena-i-vazeci-cjenik-u-dm-u-2906632?json")
_DM_BLOB = re.compile(r"resource/blob/\d+/[0-9a-f]+/[^\"\s]*?cijenik-(\d+)-data\.xlsx")


def dm_discover(client: httpx.Client) -> str | None:
    text = fetch(client, DM_CMS).decode("utf-8", "replace")
    found = {m.group(0): int(m.group(1)) for m in _DM_BLOB.finditer(text)}
    if not found:
        return None
    return "https://content.services.dmtech.com/rootpage-dm-shop-hr-hr/" + max(found, key=found.get)


def dm_run(client: httpx.Client, dm_url: str | None) -> dict:
    """dm.hr's one national XLSX: `dm_url` if given, else the newest one
    the CMS lists (dm_discover)."""
    entry: dict = {"files": [], "errors": []}
    if not dm_url:
        try:
            dm_url = dm_discover(client)
        except Exception as e:  # noqa: BLE001
            entry["errors"].append({"url": DM_CMS, "error": str(e)})
            return entry
        if not dm_url:
            entry["errors"].append("dm.hr CMS listed no price list")
            return entry
    try:
        content = fetch(client, dm_url)
        filename = unquote(dm_url.rsplit("/", 1)[-1])
        save("dm_hr", TODAY, filename, content)
        entry["files"].append(filename)
    except Exception as e:  # noqa: BLE001
        entry["errors"].append({"url": dm_url, "error": str(e)})
    return entry


RUNNERS = {"konzum": konzum_run, "lidl_hr": lidl_run}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chains", help="comma-separated subset of: konzum,lidl_hr,dm_hr")
    parser.add_argument("--date", help="YYYY-MM-DD, defaults to today (konzum/lidl_hr only)")
    parser.add_argument("--dm-url", help="a dm.hr XLSX blob URL; default: the newest the CMS lists (dm_discover)")
    args = parser.parse_args()

    only_date = date.fromisoformat(args.date) if args.date else TODAY
    selected = args.chains.split(",") if args.chains else ["konzum", "lidl_hr", "dm_hr"]

    ROOT.mkdir(parents=True, exist_ok=True)
    with httpx.Client(headers={"User-Agent": UA}, timeout=TIMEOUT, follow_redirects=True) as client:
        for chain in selected:
            if chain == "dm_hr":
                result = dm_run(client, args.dm_url)
            elif chain in RUNNERS:
                result = RUNNERS[chain](client, only_date)
            else:
                print(f"unknown chain: {chain}")
                continue
            print(f"{chain}: {len(result['files'])} files, {len(result['errors'])} errors")
            for err in result["errors"]:
                print(f"  error: {err}")


if __name__ == "__main__":
    main()
