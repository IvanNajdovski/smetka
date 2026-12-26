"""Today's prices in the chains' web shops -> online_prices, shown on the
product page as lines of their own ("Order online"), never among the store
prices: no "cheapest", no market price, no shopping plan.

A shop product counts only when it is one of the chain's own price-list
listings, so a shop never creates silver or gold:
- Ramstore, Viola and Eurofarm name products exactly as their price lists do:
  matched by name every day (new products come in by themselves);
- Amaro and Zegin name them differently: data/<chain>_shop_matches.tsv,
  matched by hand (shop id, shop name, listing text).
A price more than MAX_RATIO away from the chain's own store price is left out
and printed: a wrong match or a different pack.

The table holds what is in stock now: each good run replaces the chain's rows,
a failed or suspiciously small one keeps them, and the API stops showing rows
older than 3 days. Raw answers: ARCHIVE_ROOT/online/<chain>/<day>.json.gz.

    uv run online_shops.py [chain ...] [--dry-run]

The ingest worker runs it once a day after the price refresh (~15 minutes,
one paced request at a time per shop). A new shop: a reader in SHOPS and its
row in online_shops (link, delivery terms). Eurofarm's price list is its web
shop's feed, so it shows in both places. Zito's bigshop.mk was
closed for maintenance on 2026-12-26 (its feed still answers: don't use it
until people can order); KAM's site has no ordering.
"""

from __future__ import annotations

import argparse
import gzip
import html
import json
import re
import sys
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.parse import urljoin

import httpx

import archiver
import db
from adapters import eurofarm

DATA = Path(__file__).resolve().parent / "data"
DELAY = 1.0
MIN_SHARE = 0.5  # fewer rows than this share of the last run's: something broke, keep the old ones
MAX_RATIO = 2.0

AMARO_API = "https://amaro.mk/wp-json/wc/store/v1/products"  # WooCommerce; robots.txt allows it
VIOLA = "https://www.viola.com.mk"
ZEGIN = "https://zegin.com.mk"
EUROFARM = "https://e-eurofarmapteka.mk"
RAMSTORE = "https://ramstoredodoma.com.mk"
RAMSTORE_PAGE = "/%D0%BE%D0%B2%D0%BE%D1%88%D1%98%D0%B5"  # any category: its filter form and token serve the whole shop


def money(text: str) -> float:
    """"1.149,00 ден." -> 1149.0, "299 ден" -> 299.0: a dot is thousands."""
    m = re.search(r"\d[\d.]*(?:,\d+)?", text)
    if not m:
        raise ValueError(f"no price in {text!r}")
    return float(m[0].replace(".", "").replace(",", "."))


def product(id_, name: str, url: str, price: float, regular: float | None, in_stock: bool) -> dict:
    return {"id": str(id_), "name": re.sub(r"\s+", " ", html.unescape(name)).strip(), "url": url, "price": price,
            "regular": regular if regular and regular > price else None, "in_stock": in_stock}


def _text(s: str) -> str:
    return re.sub(r"<[^>]+>", " ", s)


def amaro_products(items: list[dict]) -> list[dict]:
    out = []
    for i in items:
        p = i["prices"]
        unit = 10 ** int(p.get("currency_minor_unit") or 0)
        if p.get("price"):
            out.append(product(i["id"], i["name"], i["permalink"], int(p["price"]) / unit,
                               int(p.get("regular_price") or 0) / unit, bool(i.get("is_in_stock"))))
    return out


def fetch_amaro(client: httpx.Client) -> tuple[list, list[dict]]:
    """~7 s a page (2026-12-26), 11 pages."""
    items: list[dict] = []
    page = pages = 1
    while page <= pages:
        r = client.get(AMARO_API, params={"per_page": 100, "page": page, "orderby": "id", "order": "asc"})
        r.raise_for_status()
        items += r.json()
        pages = int(r.headers.get("x-wp-totalpages") or 0)
        page += 1
        time.sleep(DELAY)
    return items, amaro_products(items)


def viola_products(items: list[dict]) -> list[dict]:
    return [product(i["id"], i["name"], f"{VIOLA}/preview/product/{i['id']}", float(i["price"]),
                    float(i.get("originalPrice") or 0), i.get("quantity", 0) > 0) for i in items if i.get("price")]


def fetch_viola(client: httpx.Client) -> tuple[list, list[dict]]:
    """The shop's own feed, 24 a page (it has no robots.txt)."""
    items: dict[str, dict] = {}
    for page in range(1, 1000):
        r = client.get(f"{VIOLA}/api/products", params={"loadAll": "false", "page": page})
        r.raise_for_status()
        d = r.json()
        items.update((p["id"], p) for p in d["products"])
        if not d["hasNext"]:
            break
        time.sleep(DELAY)
    else:
        raise RuntimeError("the feed never ends")
    return list(items.values()), viola_products(list(items.values()))


def zegin_products(page: str) -> list[dict]:
    """A list page's cards; the id is the last part of the product's address.
    A sold-out one keeps its cart form, with an "outofstock" field ("Нема на
    залиха") instead of the button."""
    out = []
    for card in page.split('<div class="product__content">')[1:]:
        link = re.search(r'product__title">\s*<a href="([^"]+)"[^>]*>(.*?)</a>', card, re.S)
        now = re.search(r'price price--original">(.*?)</div>', card, re.S)
        was = re.search(r'price price--listed">(.*?)</div>', card, re.S)
        if link and now:
            slug = link[1].rstrip("/").rsplit("/", 1)[-1]
            out.append(product(slug, _text(link[2]), f"{ZEGIN}/mk/{slug}", money(_text(now[1])),
                               money(_text(was[1])) if was else None, 'name="outofstock"' not in card and "button--add-to-cart" in card))
    return out


def fetch_zegin(client: httpx.Client) -> tuple[list, list[dict]]:
    """~294 pages of 20, ~2.5 s each."""
    found: dict[str, dict] = {}
    last = 0
    page = 0
    while page <= last:
        r = client.get(f"{ZEGIN}/mk/products", params={"page": page})
        r.raise_for_status()
        cards = zegin_products(r.text)
        if not cards:
            raise RuntimeError(f"page {page} has no products")
        found.update((c["id"], c) for c in cards)
        last = max([last, *map(int, re.findall(r"[?&;]page=(\d+)", r.text))])
        page += 1
        time.sleep(DELAY)
    return list(found.values()), list(found.values())


def ramstore_products(page: str) -> list[dict]:
    out = []
    for card in re.split(r'(?=<div class="product-item" data-productid=")', page)[1:]:
        link = re.search(r'product-title">\s*<a href="([^"]+)"[^>]*>(.*?)</a>', card, re.S)
        now = re.search(r'actual-price">([^<]+)<', card)
        was = re.search(r'old-price">([^<]+)<', card)
        if link and now:
            out.append(product(re.search(r'data-productid="(\d+)"', card)[1], link[2], urljoin(RAMSTORE, link[1]),
                               money(html.unescape(now[1])), money(html.unescape(was[1])) if was else None,
                               "itemquantity" in card))
    return out


def _form(value, name: str = ""):
    """A nested object as the form fields the shop's own script sends."""
    if isinstance(value, dict):
        for k, v in value.items():
            yield from _form(v, f"{name}[{k}]" if name else k)
    elif isinstance(value, list):
        for i, v in enumerate(value):
            yield from _form(v, f"{name}[{i}]")
    else:
        yield name, "" if value is None else str(value).lower() if isinstance(value, bool) else str(value)


def fetch_ramstore(client: httpx.Client) -> tuple[list, list[dict]]:
    """The list behind every category page (POST Catalog/OBAjaxFilterProducts),
    asked for the whole shop, 100 a page. Prices are those of the shop's
    default delivery zone (Skopje Centar). The server can take 45 s a page."""
    first = client.get(RAMSTORE + RAMSTORE_PAGE)
    first.raise_for_status()
    token = re.search(r'name="__RequestVerificationToken"[^>]*value="([^"]+)"', first.text)
    start = "obajaxfilter.filter = "
    if not token or start not in first.text:
        raise RuntimeError("the category page has no filter form")
    query = json.JSONDecoder().raw_decode(first.text, first.text.index(start) + len(start))[0]
    query["cid"] = 0  # every category
    found: dict[str, dict] = {}
    last = page = 1
    while page <= last:
        time.sleep(DELAY)
        query["PagingFilteringContext"].update(PageNumber=page, PageSize=100)
        r = client.post(f"{RAMSTORE}/Catalog/OBAjaxFilterProducts",
                        data={**dict(_form(query)), "__RequestVerificationToken": token[1]})
        r.raise_for_status()
        cards = ramstore_products(r.text)
        if not cards:
            raise RuntimeError(f"page {page} has no products")
        found.update((c["id"], c) for c in cards)
        last = max([last, *map(int, re.findall(r"changePage\((\d+)\)", r.text))])
        page += 1
    return list(found.values()), list(found.values())


def eurofarm_products(items: list[dict]) -> list[dict]:
    """The price list's own rules (parsers/eurofarm.py): `acena` is the price
    now only when it is above 0 and below `cena`."""
    out = []
    for i in items:
        full, action = float(i.get("cena") or 0), float(i.get("acena") or 0)
        if i.get("naslov_mk") and full:
            out.append(product(i["id"], i["naslov_mk"], f"{EUROFARM}/product.php?product={i['id']}",
                               action if 0 < action < full else full, full, float(i.get("kolicina") or 0) > 0))
    return out


def fetch_eurofarm(client: httpx.Client) -> tuple[list, list[dict]]:
    items: dict[int, dict] = {}
    for _label, url, form in eurofarm.discover(client):
        time.sleep(DELAY)
        r = client.post(url, data=form)
        r.raise_for_status()
        items.update((p["id"], p) for p in r.json()["proizvodi"]["data"])
    return list(items.values()), eurofarm_products(list(items.values()))


SHOPS = {"amaro": fetch_amaro, "viola": fetch_viola, "zegin": fetch_zegin, "ramstore": fetch_ramstore,
         "eurofarm": fetch_eurofarm}
BY_NAME = {"viola", "ramstore", "eurofarm"}


def name_key(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip().upper()


def reviewed_matches(chain: str) -> dict[str, str]:
    """Shop product id -> listing text, from the hand-checked file."""
    lines = [l for l in (DATA / f"{chain}_shop_matches.tsv").read_text().splitlines() if l and not l.startswith("#")]
    return {shop_id: raw for shop_id, _name, raw in (l.split("\t") for l in lines[1:])}


def name_matches(conn, chain: str, products: list[dict]) -> dict[str, str]:
    """Shop product id -> the one listing with the same name."""
    listings = defaultdict(set)
    for (raw,) in conn.execute("select s.raw_string from silver_products s join chains c on c.id = s.chain_id where c.slug = %s", (chain,)):
        listings[name_key(raw)].add(raw)
    out = {}
    for p in products:
        same = listings.get(name_key(p["name"]), ())
        if len(same) == 1:
            out[p["id"]] = next(iter(same))
    return out


def store_prices(conn, chain: str) -> dict[str, float]:
    """Listing text -> its product's latest price in the chain's stores."""
    return dict(conn.execute(
        """select distinct on (s.raw_string) s.raw_string, t.price
           from gold_chain_prices t join chains c on c.id = t.chain_id and c.slug = %s
           join silver_products_gold_product l on l.gold_product_id = t.gold_product_id
           join silver_products s on s.id = l.silver_product_id and s.chain_id = c.id
           where not t.second_class and not t.short_dated and not t.reduced
           order by s.raw_string, t.day desc""", (chain,)).fetchall())


def rows_of(products: list[dict], known: dict[str, str], in_store: dict[str, float]) -> tuple[list[dict], list[str]]:
    """The matched products in stock, and those whose price says otherwise."""
    rows, odd = [], []
    for p in products:
        raw = known.get(p["id"])
        if raw is None or not p["in_stock"] or p["price"] <= 0:
            continue
        shelf = in_store.get(raw)
        # a sale may well halve the price, here or in the stores: either price will do
        near = [x for x in (p["price"], p["regular"]) if x and shelf and 1 / MAX_RATIO <= x / shelf <= MAX_RATIO]
        if shelf and not near:
            odd.append(f"{p['name']} {p['price']:g} online, {shelf:g} in store ({raw})")
            continue
        rows.append({"shop_product_id": p["id"], "raw_string": raw, "name": p["name"], "url": p["url"],
                     "price": p["price"], "regular": p["regular"]})
    return rows, odd


def write(conn, chain: str, rows: list[dict], day: date) -> int:
    """Replace the chain's rows; refuses a run far smaller than the last."""
    with conn.transaction(), conn.cursor() as cur:
        cur.execute("select s.chain_id from online_shops s join chains c on c.id = s.chain_id where c.slug = %s for update of s", (chain,))
        shop = cur.fetchone()
        if not shop:
            raise RuntimeError(f"{chain} has no online_shops row")
        cur.execute("select count(*) from online_prices where chain_id = %s", (shop[0],))
        had = cur.fetchone()[0]
        if not rows or len(rows) < had * MIN_SHARE:
            raise RuntimeError(f"only {len(rows)} products against {had} last time, kept the old ones")
        cur.execute("delete from online_prices where chain_id = %s", (shop[0],))
        cur.executemany(
            """insert into online_prices (chain_id, shop_product_id, raw_string, name, url, price, regular, seen_on)
               values (%(chain_id)s, %(shop_product_id)s, %(raw_string)s, %(name)s, %(url)s, %(price)s, %(regular)s, %(day)s)""",
            [{**r, "chain_id": shop[0], "day": day} for r in rows])
    return len(rows)


def archive(chain: str, items: list, day: date) -> None:
    path = archiver.ROOT / "online" / chain / f"{day.isoformat()}.json.gz"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(json.dumps(items, ensure_ascii=False).encode()))


def run_shop(chain: str, dry_run: bool) -> bool:
    try:
        with httpx.Client(headers={"User-Agent": archiver.UA}, timeout=90, follow_redirects=True) as client:
            items, products = SHOPS[chain](client)
        if not products:
            raise RuntimeError("the shop lists no products")
        if not dry_run:
            archive(chain, items, archiver.TODAY)
        with db.connect() as conn:
            known = name_matches(conn, chain, products) if chain in BY_NAME else reviewed_matches(chain)
            rows, odd = rows_of(products, known, store_prices(conn, chain))
            if dry_run:
                conn.rollback()
            else:
                write(conn, chain, rows, archiver.TODAY)
    except Exception as e:  # noqa: BLE001 — one shop down never stops the others
        print(f"{chain}: FAILED, last prices kept: {type(e).__name__}: {e}", flush=True)
        return False
    print(f"{chain}: {len(products)} products in the shop, {len(known)} known, {len(rows)} in stock and stored"
          f"{' (dry run)' if dry_run else ''}, {len(odd)} left out for their price", flush=True)
    for line in odd[:20]:
        print(f"  {line}", flush=True)
    return True


def run(chains: list[str], dry_run: bool = False) -> int:
    """The shops are different servers: one thread each. Returns the failures."""
    with ThreadPoolExecutor(len(chains)) as pool:
        return list(pool.map(lambda c: run_shop(c, dry_run), chains)).count(False)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("chains", nargs="*")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    if unknown := set(args.chains) - set(SHOPS):
        ap.error(f"no reader for {', '.join(sorted(unknown))}")
    sys.exit(1 if run(args.chains or list(SHOPS), args.dry_run) else 0)
