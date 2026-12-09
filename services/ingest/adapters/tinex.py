"""Tinex: ceni.tinex.mk runs the same price-check software as
proverkanaceni.mk (same `org`/`search`/`perPage`/`page` GET, same table and
"Прикажи 1 - 100 од N артикли" text; checked live 2026-11-15), on Tinex's
own host. http and https both answer. Since 2026-11-29 the NAS worker's
https connections get "Connection reset by peer" (a PC on the same line
still gets 200), so `discover()` falls back to plain http when https is
cut, and `TINEX_BASE` (env) can pin either one. The prices are public, so
http loses nothing.

Every store with a price list is archived (user, 2026-11-30). On 2026-11-15
the server took ~0.6 s a row (55-95 s a page), so only 7 Skopje stores were
taken; on 2026-11-30 a 100-row page took ~2.5 s. Pages are capped at 100
rows whatever `perPage` says. The site throttles with a 403 after ~18
requests a few seconds apart, so every request (these first pages too, and
`archiver.DELAYS` for the rest) waits 20 s, and a 403 backs off
(`archiver.THROTTLE_403`). 37 stores, ~198k rows, ~2,000 pages: ~12.5
hours a day at 20 s (none of 26 requests 22 s apart got a 403).

The roster (`org` ids) has stores, a few "Конто ..." accounting units that
publish a list of their own (kept: they are priced places), entries with no
rows (left out: 512 Аеродром, 513 Карпош 4, 521 Кисела Вода 1, 524 Конто
Кисела Вода 2, 546 Конто Охрид 2, 571 Првомајска, all 0 rows on 2026-11-30) and a reserve
(559). Addresses come from tinex.com.mk/marketi where the store is listed
there; the rest keep their town only.
"""

import os
import re
import time

import httpx

BASE = os.environ.get("TINEX_BASE", "https://ceni.tinex.mk").rstrip("/")
HTTP_BASE = "http://ceni.tinex.mk"
PER_PAGE = 100
# seconds between this module's own requests, and the 403 back-off
FIRST_PAGE_DELAY = 20.0
THROTTLE_BACKOFF = 60.0
THROTTLE_RETRIES = 4
# (org id, name on the price site, address from tinex.com.mk/marketi, city)
_ROSTER = [
    ("511", "Тинекс - Карпош 3", "ул. Никола Русински бр. 17", "Скопје"),
    ("517", "Спот - Шипад", "бул. Кочо Рацин бр. 14", "Скопје"),
    ("523", "Спот - Водњанска", "", "Скопје"),
    ("525", "Тинекс Деликатес - Водно", "ул. Питу Гули бр. 59", "Скопје"),
    ("526", "Спот - Државна Болница", "ул. Мајка Тереза бр. 41", "Скопје"),
    # tinex.com.mk calls it "Центар 2"; the price site has only "Центар"
    ("527", "Тинекс - Центар", "ул. Васил Главинов бр. 3", "Скопје"),
    ("528", "Спот - Младина", "", "Скопје"),
    ("529", "Тинекс - Илинден", "ул. 2 бр. 1", "Скопје"),
    ("530", "Супер Тинекс - Гевгелија", "ул. Васил Главинов бр. 4", "Гевгелија"),
    ("533", "Тинекс - Охрид 1", "бул. Македонски просветители бр. 1 (Комплекс Летница)", "Охрид"),
    ("536", "Тинекс - Ѓорче Петров", "ул. Ѓорче Петров бр. 22", "Скопје"),
    ("540", "Тинекс - Порта Аеродром", "ул. Методија Шаторов Шарло бр. 1, локал 10", "Скопје"),
    ("542", "Тинекс - Кавадарци", "плоштад Маршал Тито бр. 1а", "Кавадарци"),
    ("547", "Тинекс - Тетово", "ул. ЈНА бр. 1 (Dervish Cara)", "Тетово"),
    ("548", "Супер Тинекс - Струмица", "ул. Климент Охридски бр. 51 (Retail Park One Stop Shop)", "Струмица"),
    ("549", "Тинекс - Мајчин Дом", "бул. Јане Сандански бр. 13", "Скопје"),
    ("552", "Тинекс - Битола 1 (Конто)", "", "Битола"),
    ("553", "Тинекс Деликатес - Буњаковец", "бул. Партизански одреди бр. 18-а", "Скопје"),
    ("554", "Тинекс - Хром (Конто)", "", "Скопје"),
    ("555", "Супер Тинекс - Раде Кончар", "бул. 3-та македонска бригада бр. 56", "Скопје"),
    ("556", "Супер Тинекс - Битола 2", "бул. Асном бр. 3", "Битола"),
    ("558", "Тинекс - ПИОМ", "ул. 23 Октомври бр. 7", "Скопје"),
    ("560", "Супер Тинекс - Ист Гејт", "ул. Беласица бр. 2 (East Gate Mall)", "Скопје"),
    ("561", "Тинекс - Годи", "ул. Перо Наков бр. 108 (Godi Retail Park)", "Скопје"),
    ("563", "Тинекс - Стара Телевизија", "ул. Никола Парапунов бр. 27", "Скопје"),
    ("565", "Супер Тинекс - Зебра", "ул. Васил Ѓоргов бр. 16", "Скопје"),
    ("572", "Тинекс - Куманово (Конто)", "", "Куманово"),
    ("574", "Тинекс - Драмски", "ул. Шекспирова бр. 6", "Скопје"),
    ("585", "Супер Тинекс - Охрид", "ул. 7-ми Ноември бр. 286", "Охрид"),
    ("588", "Тинекс - Драчево (Конто)", "", "Скопје"),
    ("589", "Тинекс - Млечен (Конто)", "", "Скопје"),
    ("590", "Тинекс - Злокуќани (Конто)", "", "Скопје"),
    ("592", "Супер Тинекс - Цветен", "", ""),
    ("594", "Тинекс Деликатес - Беко", "ул. Даме Груев бр. 14", "Скопје"),
    ("596", "Супер Тинекс - Лиса", "бул. Видое Смилески-Бато бр. 8", "Скопје"),
    ("598", "Супер Тинекс - Прилеп", "ул. Методија Шаторов Шарло бр. 22", "Прилеп"),
    ("599", "Тинекс - Прашка", "ул. Прашка бр. 15", "Скопје"),
]
STORES = [{"external_id": i, "name": n, "address": a, "city": c} for i, n, a, c in _ROSTER]
_TOTAL_ITEMS_RE = re.compile(r"Прикажи\s+[\d,]+\s*-\s*[\d,]+\s+од\s+([\d,]+)\s+артикли")


def list_stores(client: httpx.Client) -> list[dict]:
    return [dict(s) for s in STORES]


def _url(store: str, page: int, base: str = BASE) -> str:
    return f"{base}/?org={store}&search=&perPage={PER_PAGE}&page={page}"


def _pick_base(client: httpx.Client, first_store: str) -> tuple[str, httpx.Response]:
    """BASE, or plain http when the https connection is cut (reset, TLS
    handshake timeout); returns the base and the first store's first page."""
    try:
        return BASE, _get_paced(client, _url(first_store, 1))
    except httpx.TransportError as exc:
        if not BASE.startswith("https://"):
            raise
        print(f"tinex: https failed ({exc!r}), trying {HTTP_BASE}", flush=True)
        return HTTP_BASE, _get_paced(client, _url(first_store, 1, HTTP_BASE))


def _get_paced(client: httpx.Client, url: str) -> httpx.Response:
    """One request, a 403 (their throttle) retried after 60, 120, 240, 480 s."""
    for attempt in range(THROTTLE_RETRIES + 1):
        resp = client.get(url)
        if resp.status_code != 403 or attempt == THROTTLE_RETRIES:
            resp.raise_for_status()
            return resp
        time.sleep(THROTTLE_BACKOFF * 2**attempt)
    raise AssertionError("unreachable")


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    """Every page of every store's list. A store showing no rows today gets
    no targets (its list may be back tomorrow)."""
    targets: list[tuple[str, str]] = []
    base = BASE
    for n, store in enumerate(STORES):
        sid = store["external_id"]
        if n:
            time.sleep(FIRST_PAGE_DELAY)
            resp = _get_paced(client, _url(sid, 1, base))
        else:
            base, resp = _pick_base(client, sid)
        m = _TOTAL_ITEMS_RE.search(resp.text)
        total = int(m.group(1).replace(",", "")) if m else 0
        pages = -(-total // PER_PAGE)
        targets += [(f"store={sid}&page={p}", _url(sid, p, base)) for p in range(1, pages + 1)]
    return targets
