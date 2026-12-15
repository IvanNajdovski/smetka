"""Shared helper for chains hosted on ceni.zur.mk (WordPress/Elementor) —
confirmed live 2026-08-29 to host at least Zurmarket (its own site root) and
Dim/ДИМ Маркети (`/dim/`). Not the same vendor as proverkanaceni.mk (see
adapters/stokomak.py/adapters/zito.py) — different domain, different
response shape (an HTML fragment embedded in JSON here, not a raw HTML
table page).

Spar is NOT covered by this platform, despite spar.mk's marketing site
redirecting to dim.mk (same operator) — its real product/price data lives
on a completely separate, live API (api.prod.spar.mk). See
adapters/spar.py's own module docstring; this file used to (wrongly) claim
Spar and Dim were the same chain, before that was found to be false.

Each chain has its own WordPress admin-ajax `action` name
(`load_prices_data` for Zurmarket, `load_dimceni_prices_data` for Dim —
confirmed live; **not** a predictable `load_{chain}ceni_prices_data`
pattern, a guess that returned bare "0", WordPress's admin-ajax response
for "no handler registered for this action"). The ajax endpoint itself is
always at the site root regardless of which chain's page path the org list
came from (confirmed: posting to `/dim/wp-admin/admin-ajax.php` 404s, only
the root `/wp-admin/admin-ajax.php` works for every chain's action).

POST params: action, org (store id), page, limit, search (empty string for
an unfiltered listing). Response: {"success": true, "data": {"html":
"<tr>...</tr>...", "total_pages": N}} — total_pages is handed over
directly, no page-1-text-parsing needed the way adapters/stokomak.py has
to. **Verify limit is actually being sent** before trusting a total_pages
reading — confirmed live that total_pages scales inversely with limit
exactly as expected (limit=5 -> 1177 pages, limit=100 -> 59 pages, both
~5,900 total items for the same store), so a wrong-looking huge page count
is far more likely a limit mix-up than a real catalog size.
"""

import httpx
from bs4 import BeautifulSoup

from adapters.stokomak import get_until

AJAX_URL = "https://ceni.zur.mk/wp-admin/admin-ajax.php"
PER_PAGE = 100


def list_stores(client: httpx.Client, page_url: str) -> list[dict]:
    """Store id/name from the `org` select on the chain's own listing page.
    No address available (same gap as Kipper/Stokomak). Both Dim and
    Zurmarket's markup include a couple of blank/duplicate placeholder
    options ahead of the real ones — dedupe on value, not just skip blanks."""
    resp = get_until(client, page_url,
                     lambda r: 'id="org-list"' in r.text or 'name="org"' in r.text, "store list")
    soup = BeautifulSoup(resp.text, "lxml")
    select = soup.find("select", id="org-list") or soup.find("select", attrs={"name": "org"})
    if select is None:
        raise RuntimeError(f"no store dropdown on {page_url} ({len(resp.content)} bytes)")

    stores = []
    seen: set[str] = set()
    for option in select.find_all("option"):
        value = (option.get("value") or "").strip()
        name = option.get_text(strip=True)
        if not value or value in seen:
            continue
        seen.add(value)
        stores.append({"external_id": value, "name": name, "address": name, "city": name})
    return stores


def discover(client: httpx.Client, page_url: str, action: str) -> list[tuple[str, str, dict]]:
    targets: list[tuple[str, str, dict]] = []
    for store in list_stores(client, page_url):
        post_data = {
            "action": action,
            "org": store["external_id"],
            "page": "1",
            "search": "",
            "limit": str(PER_PAGE),
        }
        resp = client.post(AJAX_URL, data=post_data)
        resp.raise_for_status()
        total_pages = resp.json().get("data", {}).get("total_pages", 0)

        targets.append((f"store={store['external_id']}&page=1", AJAX_URL, post_data))
        for page in range(2, total_pages + 1):
            page_data = {**post_data, "page": str(page)}
            targets.append(
                (f"store={store['external_id']}&page={page}", AJAX_URL, page_data)
            )
    return targets
