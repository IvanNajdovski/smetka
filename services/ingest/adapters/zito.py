"""Zito: same proverkanaceni.mk platform as Stokomak (see
adapters/stokomak.py), just a different subdomain —
zito.proverkanaceni.mk instead of stokomak.proverkanaceni.mk. Confirmed
live 2026-08-29: identical store-picker shape, identical column headers,
identical page-count-from-page-1 mechanism, identical price/promo/date
formats. 90 real stores, org ids not dense (2, 4, 5, 6, 7, 8, 9...).

Reuses adapters/stokomak.py's list_stores()/discover() via the `base`
parameter rather than duplicating them — there's no Zito-specific logic to
write.
"""

import httpx

from adapters import stokomak

BASE = "https://zito.proverkanaceni.mk"


def list_stores(client: httpx.Client) -> list[dict]:
    return stokomak.list_stores(client, base=BASE)


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    return stokomak.discover(client, base=BASE)
