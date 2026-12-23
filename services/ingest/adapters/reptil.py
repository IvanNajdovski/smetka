"""Reptil (29 markets, mostly Skopje, some in Vinica). Looked at live
2026-12-23; NOT registered in archiver.CHAINS yet (see "Consent").

**No per-store price lists.** reptilmarketi.mk/mk/pricelists reads its
stores from cms.reptilmarketi.mk/wp-json/wp/v2/pages/8 (`acf.locations`: 29
markets and 2 "Кроко Кујна" kitchens), and every one's `pricelist` link is
the same: marketonline.mk, Reptil's online shop. So, like Eurofarm, the
shop's catalogue is captured as ONE synthetic "online" store. The home page
says the online price is "100% иста цена како на полица"; nothing says which
market stocks what.

The shop is WooCommerce. Its public Store API answers a plain GET, 100
products a page at most, with the total in the X-WP-Total/X-WP-TotalPages
headers (5,907 products, 60 pages). A page took ~14 s, so keep one worker.
Sorted by id so products added during a run don't shift the pages.

**Consent.** The price-list page says "Забрането е нивно превземање и
користење без согласност" (downloading and using the prices without consent
is forbidden). The user decides before anything is fetched daily.
"""

import httpx

API_URL = "https://marketonline.mk/wp-json/wc/store/v1/products"
PER_PAGE = 100
ONLINE_STORE_ID = "online"


def list_stores(client: httpx.Client) -> list[dict]:
    """One synthetic store: see the module docstring."""
    return [{"external_id": ONLINE_STORE_ID, "name": "Reptil Online", "address": "Online", "city": "Online"}]


def _page_url(page: int, per_page: int = PER_PAGE) -> str:
    return f"{API_URL}?per_page={per_page}&page={page}&orderby=id&order=asc"


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    resp = client.get(_page_url(1, per_page=1))  # headers only matter: one product is enough
    resp.raise_for_status()
    total = int(resp.headers["x-wp-total"])
    pages = -(-total // PER_PAGE)
    return [(f"store={ONLINE_STORE_ID}&page={page}", _page_url(page)) for page in range(1, pages + 1)]
