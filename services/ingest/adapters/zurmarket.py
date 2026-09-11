"""Zurmarket: hosted on ceni.zur.mk (its own site root) — see
adapters/ceni_zur.py for the shared platform mechanism this delegates to.
21 real stores (named locations, org ids not dense: 5, 40, 43, 2, 4, 8...).
"""

import httpx

from adapters import ceni_zur

PAGE_URL = "https://ceni.zur.mk/"
ACTION = "load_prices_data"


def list_stores(client: httpx.Client) -> list[dict]:
    return ceni_zur.list_stores(client, PAGE_URL)


def discover(client: httpx.Client) -> list[tuple[str, str, dict]]:
    return ceni_zur.discover(client, PAGE_URL, ACTION)
