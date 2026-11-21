"""Amaro (Skopje supermarkets): same proverkanaceni.mk platform as
Stokomak/Zito/Viola (see adapters/stokomak.py), confirmed live 2026-11-12 at
`amaro.proverkanaceni.mk`. 7 stores, org ids 1..7, about 2,500 items each.

Served over plain http only: https doesn't connect (2026-11-12).
"""

import httpx

from adapters import stokomak

BASE = "http://amaro.proverkanaceni.mk"


def list_stores(client: httpx.Client) -> list[dict]:
    return stokomak.list_stores(client, base=BASE)


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    return stokomak.discover(client, base=BASE)
