"""Dim (ДИМ Маркети): hosted on ceni.zur.mk under `/dim/` — see
adapters/ceni_zur.py for the shared platform mechanism this delegates to.
spar.mk fully redirects to dim.mk (same operator/site), so Spar is not a
separate chain — this adapter covers both. 25 real stores, org ids not
dense (17, 18, 22, 23, 24...).
"""

import httpx

from adapters import ceni_zur

PAGE_URL = "https://ceni.zur.mk/dim/"
ACTION = "load_dimceni_prices_data"


def list_stores(client: httpx.Client) -> list[dict]:
    return ceni_zur.list_stores(client, PAGE_URL)


def discover(client: httpx.Client) -> list[tuple[str, str, dict]]:
    return ceni_zur.discover(client, PAGE_URL, ACTION)
