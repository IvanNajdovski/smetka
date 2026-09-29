"""Viola (pharmacy chain): same proverkanaceni.mk platform as Stokomak/Zito
(see adapters/stokomak.py) — a third chain on this vendor, confirmed live
2026-09-18 by following a "Проверка на цени" (price check) link off Viola's
own apteki.html page to `viola.proverkanaceni.mk`. Identical store-picker
shape, identical "Прикажи X - Y од Z артикли" pagination text. 19 real
stores (Skopje-area pharmacy names — Црниче, Буњаковец, Центар, ...), org
ids a dense 1..19 sequence this time (unlike Stokomak/Zito's sparse ids).

Reuses adapters/stokomak.py's list_stores()/discover() via the `base`
parameter — there's no Viola-specific logic to write, same as
adapters/zito.py.
"""

import httpx

from adapters import stokomak

BASE = "https://viola.proverkanaceni.mk"


def list_stores(client: httpx.Client) -> list[dict]:
    return stokomak.list_stores(client, base=BASE)


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    return stokomak.discover(client, base=BASE)
