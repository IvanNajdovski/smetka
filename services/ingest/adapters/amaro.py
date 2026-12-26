"""Amaro (Skopje supermarkets): same proverkanaceni.mk platform as
Stokomak/Zito/Viola (see adapters/stokomak.py), confirmed live 2026-11-12 at
`amaro.proverkanaceni.mk`. 8 stores, org ids 1..8, about 2,500 items each.

Served over plain http only: https doesn't connect (2026-11-12).

**Backup: the web shop.** The price list stopped answering on 2026-12-22.
amaro.mk is a WooCommerce shop with the open Store API (robots.txt allows
it). It is no replacement: ~1,070 products, mostly alcohol and coffee,
against ~3,800 listings, one price for the chain and other names. So it is
used only when the price list fails AND no price list was archived in the last
BACKUP_AFTER_DAYS days: until then chain_stats.py keeps the last list's prices
on the site, and those cover far more. parsers/amaro.py turns the shop's
products into the price list's own listings (data/amaro_shop_matches.tsv,
reviewed by hand). The list is tried first every day, so it takes over again
by itself.
"""

import json
from datetime import timedelta

import httpx

from adapters import stokomak
from parsers import amaro as amaro_parser

BASE = "http://amaro.proverkanaceni.mk"
SHOP_API = "https://amaro.mk/wp-json/wc/store/v1/products"
SHOP_PER_PAGE = 100
BACKUP_AFTER_DAYS = 3  # chain_stats.CARRY_DAYS (tests/test_amaro_shop.py keeps them equal)


def list_stores(client: httpx.Client) -> list[dict]:
    return stokomak.list_stores(client, base=BASE)


def _is_price_list(label: str) -> bool:
    return label.startswith("store=") and "&shop=" not in label


def recent_price_list() -> str | None:
    """The latest day, up to BACKUP_AFTER_DAYS ago, whose manifest holds a
    real Amaro price list."""
    import archiver  # it imports this module

    for back in range(BACKUP_AFTER_DAYS + 1):
        day = (archiver.TODAY - timedelta(days=back)).isoformat()
        path = archiver.MANIFESTS / f"{day}.json"
        if not path.exists():
            continue
        files = json.loads(path.read_text()).get("chains", {}).get("amaro", {}).get("files", [])
        if any(_is_price_list(f["label"]) for f in files):
            return day
    return None


def discover_shop(client: httpx.Client) -> list[tuple[str, str]]:
    """The shop's pages (no store in the label: parse.py hands them to the
    parser as context), then one small file per store naming the page count."""
    head = client.get(f"{SHOP_API}?per_page=1")
    head.raise_for_status()
    total = int(head.headers.get("x-wp-total") or 0)
    if not total:
        raise RuntimeError("web shop lists no products")
    pages = -(-total // SHOP_PER_PAGE)
    targets = [(f"shop&page={p}", f"{SHOP_API}?per_page={SHOP_PER_PAGE}&page={p}&orderby=id&order=asc")
               for p in range(1, pages + 1)]
    return targets + [(f"store={s}&shop={pages}", f"{SHOP_API}?per_page=1") for s in amaro_parser.shop_stores()]


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    try:
        return stokomak.discover(client, base=BASE)
    except Exception as e:  # noqa: BLE001 — any failure of the price list
        if (day := recent_price_list()) is not None:
            print(f"amaro: price list failed ({e}); the list of {day} still counts, web shop not used")
            raise
        print(f"amaro: price list failed ({e}) and none in {BACKUP_AFTER_DAYS} days, using the web shop")
        return discover_shop(client)
