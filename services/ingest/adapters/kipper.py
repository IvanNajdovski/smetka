"""Kipper: store roster comes from paginating a WordPress/Elementor listing
page (no API for this part), but each store's price data is a WordPress
admin-ajax.php DataTables endpoint that only reads $_POST — an identical
request as GET returns zero rows (verified live 2026-08-28). See
adapters/base.py for the (label, url, post_data) 3-tuple target shape this
adapter uses that Vero/KAM/Ramstore don't need.

Store roster: /marketet/ (page 1) then /marketet/{n}/ (page 2+, plain GET,
not the AJAX "Load More" endpoint the button itself uses in-browser — this
page-numbered URL is what "Load More" is a client-side wrapper around, and
fetching it directly needs no JS). Verified live: 164 real stores across 9
pages; a page with zero new store cards means the end. Each store card's
`<article class="... post-{ID} ...">` class carries the WordPress post id
`get_products_data` needs — no per-store page visit required for that,
unlike KAM/Ramstore's store metadata (see list_stores()'s docstring for the
address gap this implies).
"""

import re

import httpx
from bs4 import BeautifulSoup

BASE = "https://kipper.mk"
STORE_LIST_URL = f"{BASE}/mk/marketet/"
AJAX_URL = f"{BASE}/wp-admin/admin-ajax.php"

_POST_ID_RE = re.compile(r"^post-(\d+)$")
# splits "Киппер 167- Штип" / "Kipper 165 – Zajas" into name/city on the
# LAST "-"/"–" — same reasoning as adapters/vero.py's address/city split
_NAME_CITY_SPLIT = re.compile(r"\s*[-–]\s*")


def list_stores(client: httpx.Client) -> list[dict]:
    """Store id/name/city from the paginated listing. **No street address**
    — the listing cards don't carry one, and getting it means visiting all
    164 stores' own pages individually (confirmed: their "Град"/"Адреса"/
    "Општина" fields are rendered by Elementor, not exposed via the site's
    own /wp-json/wp/v2/posts REST API, which also turned out noisier than
    the listing pages — 167 posts total but only 164 are stores, and slugs
    are inconsistently URL-encoded Cyrillic vs Latin). Deliberately not
    doing that extra 164-request pass for now — same kind of gap as Vero
    having no coordinates at all; fill in later if store-level geocoding
    needs it, rather than blocking this chain on it now.
    """
    stores: dict[str, dict] = {}  # keyed by post_id, dict = dedupe across pages
    for page in range(1, 30):  # safety ceiling, well above the observed 9
        url = STORE_LIST_URL if page == 1 else f"{STORE_LIST_URL}{page}/"
        resp = client.get(url)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "lxml")

        before = len(stores)
        for article in soup.find_all("article", class_=_POST_ID_RE):
            post_id = next(
                (m.group(1) for c in article.get("class", []) if (m := _POST_ID_RE.match(c))),
                None,
            )
            link = article.find("a", href=True)
            h3 = article.find("h3")
            if not post_id or not link:
                continue
            title = h3.get_text(strip=True) if h3 else ""
            parts = _NAME_CITY_SPLIT.split(title)
            city = parts[-1] if len(parts) > 1 else ""
            stores[post_id] = {
                "external_id": post_id,
                "name": title,
                "address": title,  # see docstring — no street address available here
                "city": city,
                "url": link["href"],
            }
        if len(stores) == before:  # no new stores on this page — done
            break
    return list(stores.values())


def discover(client: httpx.Client) -> list[tuple[str, str, dict]]:
    return [
        (
            f"store={store['external_id']}",
            AJAX_URL,
            {
                "action": "get_products_data",
                "post_id": store["external_id"],
                "draw": "1",
                "start": "0",
                # a huge length rather than a per-store recordsTotal lookup —
                # confirmed live that an oversized length safely returns
                # everything (PHP array slicing past the end, no error),
                # cheaper than a two-request-per-store dance to size it exactly
                "length": "999999",
            },
        )
        for store in list_stores(client)
    ]
