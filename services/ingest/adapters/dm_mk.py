"""dm.mk (German drugstore chain, North Macedonia): price disclosure is a
Publitas digital flipbook (`view.publitas.com`). Each category's price list
is a sequence of rendered page images, read by local OCR
(`parsers/dm_mk.py`), plus the PDF text Publitas keeps for each page in the
same `spreads.json` responses, one table cell a line (`parsers/dm_text.py`:
exact names and SKUs). Both are archived: the images as `store=...` files,
the `spreads.json` responses as `text&category=X&part=N`.

**Category list**: scraped from dm.mk's own `/pretstavuvanje-na-ceni-2858352`
page (14 real categories, confirmed live 2026-09-18) — hardcoded below
rather than re-scraped every run, since this list changes rarely and
scraping it needs `dm.mk`'s own site, a third domain beyond Publitas.

**Real, load-bearing discovery, confirmed live**: Publitas's
`spreads.json?version=X&page=1` endpoint (found by watching real network
requests while paging through a category in a live browser — the
`og:image` meta tag's own signed `view-private.publitas.com` URL, found
earlier, needs session/signing params and just hangs on a bare request;
THIS endpoint doesn't) returns real, DIRECTLY FETCHABLE (no signing, no
session) image URLs at several resolutions (`at2400`/`at2000`/`at1600`/...)
— for EVERY page in the category, in ONE response. `page=1` is a required
query param but NOT real pagination — confirmed live: `page=0` and
`page=2` both 400 ("Invalid page"), while `page=1` returns the complete
page array regardless of how many pages the category actually has (21 for
"Нега на коса", verified against `numPages`). So discovery only ever
needs ONE request per category, not one per page.

The `version` query param LOOKS edition-specific (a 40-char hex-like
string) but is confirmed live to be **reusable across every edition on
the account** — the same value that works for "Нега на коса" also returns
real, correct, different content for "Парфеми" (different editionId,
different page UUIDs, both real, not a stale/cached response).

233 total real pages confirmed across all 14 categories (2026-09-18):
Нега на коса 21, Декоративна козметика 66, Нега на лице 14, Нега на тело
30, Парфеми 8, Нега на мажи 8, Бебиња и деца 16, Сезонски производи 8,
Исхрана 14, Додатоци во исхрана 15, Домаќинство 23, Домашни миленичиња 3,
Патни пакувања 2, Производи на каса 5.
"""

import httpx

ACCOUNT = "dm-drogerie-markt-makedonia"
BASE = "https://view.publitas.com"
VERSION = "YWZkMWU0OTBhY2QyY2M1MDVmNDI5N2E2M2MyZjYwMDQ2MjQ3NjU4Mw=="
IMAGE_RESOLUTION = "at2400"  # 2730x2110; at2000 (2275 px) left ~55% of SKUs unread (2026-11-08)
NATIONAL_STORE_ID = "national"
MAX_SPREADS_PARTS = 5  # 80 pages a part; the largest category has 147 pages

CATEGORIES = {
    "negha-na-kosa": "negha-na-kosa-dm-makedonija",
    "dekorativna-kozmetika": "dekorativna-kozmetika-dm-makedonija-9ajwvazbpa_v",
    "negha-na-litse": "negha-na-litse-dm-makedonija-89eov9ow4qyk",
    "negha-na-telo": "negha-na-telo-dm-makedonija-_v4_ov8z7wob",
    "parfemi": "parfemi-dm-makedonija-89eov9ebbq_k",
    "negha-na-mazhi": "negha-na-mazhi-dm-makedonija-apjd6p_xeya9",
    "bebinja-i-detsa": "bebe-10-04-2025-proba",
    "sezonski-proizvodi": "sezonski-proizvodi-dm-makedonija-89eov9gbbpkk",
    "iskhrana": "iskhrana-dm-makedonija-byg3_ykgb47k",
    "dodatotsi-vo-iskhrana": "dodatotsi-vo-iskhrana-dm-makedonija-olrwqvlj7ev6",
    "domakjinstvo": "domakjinstvo-dm-makedonija-edlgp88eyq_9",
    "domasni-milenichinja": "domasni-milenici-14-04-2025",
    "patni-pakuvanja": "patni-pakuvanja-dm-makedonija-vpgj8exgebd6",
    "proizvodi-na-kasa": "proizvodi-na-kasa-dm-makedonija",
}


def list_stores(client: httpx.Client) -> list[dict]:
    """One synthetic national store — dm.mk's own page explicitly states
    prices apply uniformly across every dm store in Macedonia ("истите
    важат во сите dm дрогерии во Македонија"), same shape as
    adapters/eurofarm.py's single "online" store for the same "no
    per-branch data" reason."""
    return [{"external_id": NATIONAL_STORE_ID, "name": "dm National", "address": "National", "city": "National"}]


def _spreads_urls(slug: str) -> list[str]:
    return [f"{BASE}/{ACCOUNT}/{slug}/spreads.json?version={VERSION}&page={n}" for n in range(1, MAX_SPREADS_PARTS + 1)]


def _category_pages(client: httpx.Client, slug: str) -> tuple[list[str], list[str]]:
    """(page image urls, spreads.json urls that hold them). spreads.json is
    paged, 80 pages a response: decorative cosmetics has 147, and before
    2026-11-08 pages 81-147 were never archived. Past the last part it
    answers 400 "Invalid page"."""
    images: list[str] = []
    parts: list[str] = []
    for n, url in enumerate(_spreads_urls(slug), start=1):
        resp = client.get(url)
        if n > 1 and resp.status_code == 400:
            break
        resp.raise_for_status()
        spreads = resp.json() if resp.content.strip() else []
        if not spreads:
            break
        parts.append(url)
        images += [f"{BASE}{page['images'][IMAGE_RESOLUTION]}" for spread in spreads for page in spread["pages"]]
    return images, parts


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    """Labels must start with `store=X` — parse.py's own `_STORE_LABEL_RE`
    extracts the store external_id from exactly that prefix, regardless
    of chain. Every page here belongs to the same synthetic national
    store (see list_stores()), so every label carries the same
    `store=national`, with category/page appended for archive-blob
    identification only (never parsed back out)."""
    targets: list[tuple[str, str]] = []
    for category_id, slug in CATEGORIES.items():
        images, parts = _category_pages(client, slug)
        for page_num, url in enumerate(images, start=1):
            targets.append((f"store={NATIONAL_STORE_ID}&category={category_id}&page={page_num}", url))
        # the same responses again, archived for their page texts
        # (parsers/dm_text.py: exact names and SKUs)
        for n, url in enumerate(parts, start=1):
            targets.append((f"text&category={category_id}&part={n}", url))
    return targets
