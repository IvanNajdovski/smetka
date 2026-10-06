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

**Verified live 2026-10-06** (from a machine that can reach the site): the
sheet link resolves, its PDF export is public (200 application/pdf, ~130 KB)
and parses to 207 rows, the same as the fixture. The homepage's "ЦЕНОВНИК"
menu links to /ценовник/ come before the sheet button, which is why
discover() prefers the sheet link over a text match. If no link is found,
discovery fails, archiver.py records "discovery failed" for this chain, and
the run exits non-zero. An HTML blob reaching the parser (e.g. the sheet made
private, so Google returns a sign-in page) is skipped with a warning.
"""

import re
from urllib.parse import parse_qs, unquote, urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

BASE = "https://atanasovski.com.mk"
# the homepage carries the "Ценовник" button; the WordPress page /ценовник/
# (percent-encoded here) carries the same sheet link as "КОН ЦЕНОВНИКОТ!".
# Both are checked so a redesign of either one is covered.
LISTING_PAGES = ["/", "/%d1%86%d0%b5%d0%bd%d0%be%d0%b2%d0%bd%d0%b8%d0%ba/"]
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


def _is_listing_page(url: str) -> bool:
    parsed = urlparse(url)
    return parsed.netloc.endswith("atanasovski.com.mk") and unquote(parsed.path).rstrip("/") in {
        unquote(p).rstrip("/") for p in LISTING_PAGES
    }


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    """The Google Sheets link wins on any listing page. The homepage's
    "ЦЕНОВНИК" menu links point at /ценовник/ (an HTML page) and come before
    the sheet button, so a plain first-match on the link text archives that
    page instead: confirmed live 2026-10-06, 0 rows a day. The text/href
    match is only a fallback for a directly hosted file, and never one of the
    listing pages themselves."""
    fallback = None
    errors = []
    for path in LISTING_PAGES:
        try:
            resp = client.get(f"{BASE}{path}")
            resp.raise_for_status()
        except httpx.HTTPError as e:
            errors.append(f"{path}: {e}")
            continue
        soup = BeautifulSoup(resp.text, "lxml")
        for a in soup.find_all("a", href=True):
            href = urljoin(str(resp.url), a["href"])
            if _SHEET_RE.search(href):
                return [(f"store={COMPANY_STORE_ID}", _export_url(href))]
            if (
                fallback is None
                and (_PRICE_LIST_RE.search(unquote(href)) or _PRICE_LIST_RE.search(a.get_text()))
                and not _is_listing_page(href)
            ):
                fallback = href
    if fallback:
        return [(f"store={COMPANY_STORE_ID}", fallback)]
    raise RuntimeError(
        f"no price-list link found on {', '.join(LISTING_PAGES)}"
        + (f" ({'; '.join(errors)})" if errors else "")
        + " — see adapters/atanasovski.py"
    )
