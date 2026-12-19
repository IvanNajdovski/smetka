"""Coslovemetics (coslovemetics.mk): Korean/Japanese cosmetics, 4 shops in
Skopje (two of them inside Bebe Home stores; the site runs Bebe Home's
WordPress theme). Confirmed live 2026-12-19:

- One price list for all shops, the legal one: `/cenovnik/?cp=N` (HTML
  table: SKU, name, regular price "2.290ден", club price or "—"). Every page
  repeats the same 34-row block of club offers above its 50 rows, and it
  shows no sale price.
- The WooCommerce Store API (`/wp-json/wc/store/v1/products`, open,
  allowed by robots.txt) gives the same products with the price a customer
  pays now (sale included), regular price, stock, categories and image.
  `per_page` is capped at 100. `X-WP-TotalPages` counts hidden products
  too (41 pages for 2,237 visible products on 2026-12-19: pages past 23 are
  `[]`), so the empty tail is archived and parsed as nothing rather than
  probed for.

The API pages are the price source (label `store=all&page=N`); the price
list pages are archived as the legal record (label `cenovnik&page=N`, no
store, so parse.py passes them by). Its regular prices equalled the API's on
all 2,145 shared SKUs on 2026-12-19.

Prices go on one synthetic store, like dm and Eurofarm; the 4 shops are
`locator_only` stores (seed_locator_stores.py) for the map.
"""

import re

import httpx

BASE = "https://coslovemetics.mk"
API = f"{BASE}/wp-json/wc/store/v1/products"
PER_PAGE = 100
STORE_ID = "all"

_LAST_PAGE_RE = re.compile(r"[?&]cp=(\d+)")


def list_stores(client: httpx.Client) -> list[dict]:
    return [{"external_id": STORE_ID, "name": "Coslovemetics (сите продавници)",
             "address": "Скопје", "city": "Скопје"}]


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    head = client.get(f"{API}?per_page=1")
    head.raise_for_status()
    total = int(head.headers.get("x-wp-total") or 0)
    api_pages = max(1, -(-total // PER_PAGE))
    targets = [(f"store={STORE_ID}&page={p}", f"{API}?per_page={PER_PAGE}&page={p}&orderby=id&order=asc")
               for p in range(1, api_pages + 1)]
    first = client.get(f"{BASE}/cenovnik/")
    first.raise_for_status()
    list_pages = max([1, *(int(n) for n in _LAST_PAGE_RE.findall(first.text))])
    targets += [(f"cenovnik&page={p}", f"{BASE}/cenovnik/?cp={p}") for p in range(1, list_pages + 1)]
    return targets
