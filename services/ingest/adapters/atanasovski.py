"""Месара Атанасовски (butcher shop chain, atanasovski.com.mk): one
company-wide PDF price list, "Kompanija_Atanasovski_Cenovnik.pdf" (a Google
Sheets export: 2 pages, ~208 items). Format and parsing quirks are in
parsers/atanasovski.py's module docstring.

The list has no per-shop breakdown — the filename and content are
company-wide ("Kompanija") — so it's captured as ONE synthetic "company"
store, the same shape as adapters/dm_mk.py's "national" and
adapters/eurofarm.py's "online" stores.

**discover() is NOT verified live yet.** The PDF was built against a copy the
user supplied on 2026-10-04 because atanasovski.com.mk was blocked by the
development environment's network policy. So discover() finds the PDF link by
its filename on the site's own pages instead of hardcoding a URL nobody has
seen. If the link isn't there, discovery fails, archiver.py records "discovery
failed" for this chain, and the run exits non-zero. Pin the real URL (or fix
LISTING_PAGES) the first time this runs from a machine that can reach the site.
"""

import re
from urllib.parse import urljoin

import httpx
from bs4 import BeautifulSoup

BASE = "https://atanasovski.com.mk"
LISTING_PAGES = ["/"]
COMPANY_STORE_ID = "company"

_PRICE_LIST_RE = re.compile(r"cenovnik|ценовник", re.IGNORECASE)


def list_stores(client: httpx.Client) -> list[dict]:
    """Exactly one synthetic store — see this module's own docstring for
    why."""
    return [
        {
            "external_id": COMPANY_STORE_ID,
            "name": "Месара Атанасовски",
            "address": "Company-wide",
            "city": "Company-wide",
        }
    ]


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    for path in LISTING_PAGES:
        resp = client.get(f"{BASE}{path}")
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "lxml")
        for a in soup.find_all("a", href=True):
            if _PRICE_LIST_RE.search(a["href"]) or _PRICE_LIST_RE.search(a.get_text()):
                return [(f"store={COMPANY_STORE_ID}", urljoin(str(resp.url), a["href"]))]
    raise RuntimeError(f"no price-list link found on {', '.join(LISTING_PAGES)} — see adapters/atanasovski.py")
