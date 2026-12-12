"""Stokomak: not hosted on stokomak.com.mk at all — that site just iframes
`stokomak.proverkanaceni.mk`, a separate shared price-check platform
(confirmed live 2026-08-28). **Confirmed a second chain on the same vendor**
(2026-08-29): Zito is `zito.proverkanaceni.mk`, byte-for-byte identical
mechanism — see adapters/zito.py, which reuses list_stores()/discover() here
via the `base` parameter rather than duplicating this file. Worth checking
any future chain for the same vendor under its own subdomain before assuming
a from-scratch investigation is needed.

Store roster: `<select name="org">` on the bare `/` page, ids not a dense
sequence (jumps 14 -> 16). Price data: paginated HTML table,
`?org={id}&search=&perPage=100&page={n}`, plain GET — `perPage` is capped
server-side at 100 regardless of what's requested (unlike Kipper, an
oversized value here doesn't return everything in one call).

Page count comes from parsing page 1's own "Прикажи 1 - 100 од 3158 артикли"
text (one request per store), **not** from probing page-by-page until an
empty-state marker. That probing approach was tried first and abandoned: it
needs a real GET per page just to check content (unlike Vero's cheap HEAD
existence check), and archiver.py fetches every real page again anyway right
after discovery — for a chain with dozens of pages per store across ~81
stores, that doubling made a real run take upwards of an hour with nothing
to show for it. Computing the page count from one request per store instead
is both correct (verified: 31 full pages + a 58-item last page exactly
matches a store with recordsTotal 3158) and an order of magnitude cheaper.
"""

import re
import time

import httpx
from bs4 import BeautifulSoup

BASE = "https://stokomak.proverkanaceni.mk"
PER_PAGE = 100
_TOTAL_ITEMS_RE = re.compile(r"Прикажи\s+[\d,]+\s*-\s*[\d,]+\s+од\s+([\d,]+)\s+артикли")
TRIES = 3


def get_until(client: httpx.Client, url: str, ok, what: str) -> httpx.Response:
    """GET `url`, retrying while `ok(resp)` is false. These hosts now and then
    answer 200 with an empty or cut-off body; parsing that as-is crashed
    discovery ("'NoneType' object has no attribute 'find_all'") or, on a
    store's page 1, quietly archived only that one page. Returns the last
    response even if never ok; callers decide whether that is fatal."""
    for attempt in range(TRIES):
        resp = client.get(url)
        resp.raise_for_status()
        if ok(resp):
            return resp
        if attempt < TRIES - 1:
            time.sleep(2 * (attempt + 1))
    print(f"{what}: {url} still incomplete after {TRIES} tries ({len(resp.content)} bytes)")
    return resp


def list_stores(client: httpx.Client, base: str = BASE) -> list[dict]:
    """Store id/name from the `org` select — no address available on this
    platform either (same gap as adapters/kipper.py; names are mostly Skopje
    municipality/neighborhood names, not full street addresses).

    `base` defaults to Stokomak's own domain — adapters/zito.py calls this
    with its own subdomain instead of duplicating the function."""
    resp = get_until(client, f"{base}/", lambda r: 'name="org"' in r.text, "store list")
    soup = BeautifulSoup(resp.text, "lxml")
    select = soup.find("select", attrs={"name": "org"})
    if select is None:
        raise RuntimeError(f"no store dropdown on {base}/ ({len(resp.content)} bytes)")

    stores = []
    for option in select.find_all("option"):
        value = (option.get("value") or "").strip()
        name = option.get_text(strip=True)
        if not value:
            continue  # the "Одберете маркет" placeholder option
        stores.append(
            {"external_id": value, "name": name, "address": name, "city": name}
        )
    return stores


def discover(client: httpx.Client, base: str = BASE) -> list[tuple[str, str]]:
    targets: list[tuple[str, str]] = []
    for store in list_stores(client, base):
        first_url = f"{base}/?org={store['external_id']}&search=&perPage={PER_PAGE}&page=1"
        # a store with no items has no "од N артикли" line either, but its
        # page still ends in </html>; a cut-off body doesn't
        resp = get_until(client, first_url,
                         lambda r: bool(_TOTAL_ITEMS_RE.search(r.text)) or "</html>" in r.text,
                         f"store {store['external_id']} page 1")
        m = _TOTAL_ITEMS_RE.search(resp.text)
        total_items = int(m.group(1).replace(",", "")) if m else 0
        num_pages = -(-total_items // PER_PAGE) if total_items else 0  # ceil div

        targets.append((f"store={store['external_id']}&page=1", first_url))
        for page in range(2, num_pages + 1):
            url = f"{base}/?org={store['external_id']}&search=&perPage={PER_PAGE}&page={page}"
            targets.append((f"store={store['external_id']}&page={page}", url))
    return targets
