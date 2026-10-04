"""Месара Атанасовски (butcher shop chain, atanasovski.com.mk): one
company-wide price list in a Google Sheet, archived as its PDF export (2
pages, ~208 items). Format and parsing quirks are in
parsers/atanasovski.py's module docstring.

The list has no per-shop breakdown — the filename and content are
company-wide ("Kompanija") — so it's captured as ONE synthetic "company"
store, the same shape as adapters/dm_mk.py's "national" and
adapters/eurofarm.py's "online" stores.

**The price list is a live Google Sheet, not a hosted file.** The site's
"Ценовник" button (an Elementor button on the homepage, pasted by the user
2026-10-04) links to
`docs.google.com/spreadsheets/d/{SHEET_ID}/edit?gid={GID}#gid={GID}`.
Fetching that link directly returns the Sheets web app's HTML, not data.
discover() re-reads the button every day (so a swapped-in sheet is picked up
automatically) and turns the link into the sheet's PDF export,
`.../export?format=pdf&gid={GID}`. The user's own copy of the list is a
Google Sheets PDF export (letter, portrait, 2 pages), which is what that URL
returns by default, so parsers/atanasovski.py's tested table layout applies.
A link that isn't a Google Sheet is fetched as-is.

**Not verified live yet**: atanasovski.com.mk and docs.google.com were both
blocked by the development environment's network policy. If the button
isn't found, discovery fails, archiver.py records "discovery failed" for
this chain, and the run exits non-zero. On the first real run, check that the
archived blob is a PDF (it starts with `%PDF`). An HTML blob means the sheet
isn't shared publicly ("anyone with the link") and the export got
redirected to a Google sign-in page.
"""

import re
from urllib.parse import parse_qs, urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

BASE = "https://atanasovski.com.mk"
LISTING_PAGES = ["/"]
COMPANY_STORE_ID = "company"

_PRICE_LIST_RE = re.compile(r"cenovnik|ценовник", re.IGNORECASE)
_SHEET_RE = re.compile(r"docs\.google\.com/spreadsheets/d/([\w-]+)")
_GID_RE = re.compile(r"gid=(\d+)")


def _export_url(href: str) -> str:
    """A Google Sheets link -> that tab's PDF export; anything else as-is."""
    m = _SHEET_RE.search(href)
    if not m:
        return href
    parsed = urlparse(href)
    gid = parse_qs(parsed.query).get("gid", [None])[0]
    if gid is None:
        gid_match = _GID_RE.search(parsed.fragment)
        gid = gid_match.group(1) if gid_match else "0"
    return f"https://docs.google.com/spreadsheets/d/{m.group(1)}/export?format=pdf&gid={gid}"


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
                return [(f"store={COMPANY_STORE_ID}", _export_url(urljoin(str(resp.url), a["href"])))]
    raise RuntimeError(f"no price-list link found on {', '.join(LISTING_PAGES)} — see adapters/atanasovski.py")
