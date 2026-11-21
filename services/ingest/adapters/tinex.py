"""Tinex: ceni.tinex.mk runs the same price-check software as
proverkanaceni.mk (same `org`/`search`/`perPage`/`page` GET, same table and
"Прикажи 1 - 100 од N артикли" text; checked live 2026-11-15), on Tinex's
own host. http and https both answer.

The server is very slow: about 0.6 s per row whatever the page size (100
rows ~55-95 s), and parallel requests time out. The roster has 48 entries
(some are accounting units, "Конто ...", or a reserve) of ~5,800 rows each,
so all of it would take ~45 hours a day. The user chose the Skopje
Деликатес and Супер Тинекс stores (2026-11-15): 7 stores of ~3,400-7,100
rows, ~35k rows (~350 pages), 6-9 hours a day. `archiver.TIMEOUTS` gives Tinex a long
read timeout. One worker: six at once timed out, and even one at a time with
Archiver's 1 s delay got 403s for minutes at a time, so `archiver.DELAYS`
waits 20 s and `THROTTLE_403` treats a 403 as a throttle (back off, retry).

The price site's roster has no addresses; they come from tinex.mk/marketi.
"""

import re

import httpx

BASE = "https://ceni.tinex.mk"
PER_PAGE = 100
# (org id, name on the price site, address from tinex.mk/marketi, city).
# User decision 2026-11-15: the Деликатес stores and every Супер Тинекс,
# in Skopje only. Супер Тинекс Првомајска (571) and Цветен (592) are left
# out: tinex.mk lists no address for them, so they may not be in Skopje.
_ROSTER = [
    ("525", "Тинекс Деликатес - Водно", "ул. Питу Гули бр. 59", "Скопје"),
    ("553", "Тинекс Деликатес - Буњаковец", "бул. Партизански одреди бр. 18-а", "Скопје"),
    ("594", "Тинекс Деликатес - Беко", "ул. Даме Груев бр. 14", "Скопје"),
    ("555", "Супер Тинекс - Раде Кончар", "бул. 3-та македонска бригада бр. 56", "Скопје"),
    ("560", "Супер Тинекс - Ист Гејт", "ул. Беласица бр. 2 (East Gate Mall)", "Скопје"),
    ("565", "Супер Тинекс - Зебра", "ул. Васил Ѓоргов бр. 16", "Скопје"),
    ("596", "Супер Тинекс - Лиса", "бул. Видое Смилески-Бато бр. 8", "Скопје"),
]
STORES = [{"external_id": i, "name": n, "address": a, "city": c} for i, n, a, c in _ROSTER]
_TOTAL_ITEMS_RE = re.compile(r"Прикажи\s+[\d,]+\s*-\s*[\d,]+\s+од\s+([\d,]+)\s+артикли")


def list_stores(client: httpx.Client) -> list[dict]:
    return [dict(s) for s in STORES]


def _url(store: str, page: int) -> str:
    return f"{BASE}/?org={store}&search=&perPage={PER_PAGE}&page={page}"


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    targets: list[tuple[str, str]] = []
    for store in STORES:
        sid = store["external_id"]
        resp = client.get(_url(sid, 1))
        resp.raise_for_status()
        m = _TOTAL_ITEMS_RE.search(resp.text)
        total = int(m.group(1).replace(",", "")) if m else 0
        pages = -(-total // PER_PAGE) if total else 1
        targets += [(f"store={sid}&page={p}", _url(sid, p)) for p in range(1, pages + 1)]
    return targets
