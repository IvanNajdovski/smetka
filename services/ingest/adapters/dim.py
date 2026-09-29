"""Dim (ДИМ Маркети): hosted on ceni.zur.mk under `/dim/` — see
adapters/ceni_zur.py for the shared platform mechanism this delegates to.
25 real stores, org ids not dense (17, 18, 22, 23, 24...).

**Spar is a separate chain, not covered by this adapter** — spar.mk's
marketing site redirects to dim.mk (same operator), but its actual
product/price data lives on a completely different, live API
(api.prod.spar.mk), confirmed 2026-09-01. See adapters/spar.py's own
module docstring for the full story; this file used to (wrongly) claim
Spar had no separate chain, before that was found to be false.
"""

import httpx

from adapters import ceni_zur

PAGE_URL = "https://ceni.zur.mk/dim/"
ACTION = "load_dimceni_prices_data"


def list_stores(client: httpx.Client) -> list[dict]:
    return ceni_zur.list_stores(client, PAGE_URL)


def discover(client: httpx.Client) -> list[tuple[str, str, dict]]:
    return ceni_zur.discover(client, PAGE_URL, ACTION)
