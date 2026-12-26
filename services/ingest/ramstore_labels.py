"""Product details from Ramstore's web shop (ramstoredodoma.com.mk): SKU, name,
categories, what the product is, ingredients, storage, maker and importer.

The price list carries only a short name. A shop page's description is up to
six lines in a fixed order, with no headings on most pages:
    what it is / ingredients / shelf life / storage / maker / importer

    uv run ramstore_labels.py fetch                  # every page not saved yet (about 2 hours for all)
    uv run ramstore_labels.py fetch --limit 20       # the next 20
    uv run ramstore_labels.py load                   # dry run: what would go to product_label_data
    uv run ramstore_labels.py load --apply

fetch needs no database and can be stopped and started again: it writes
data/brand-catalogs/ramstore_products.json as it goes. load matches a page to
a Ramstore listing by name (the price list has no SKU), as
chain_site_images.py does, and writes one row per gold product with source
'ramstore'; label_facts.py then reads the ingredients.

Some pages carry another product's text (Smirnoff vodka described as a
Fontaine du Sud wine, Eva tuna with corn flakes' ingredients), so load holds
back a page whose description shares no word with its name or category, and
lists it. A person's verdict on a page (data/ramstore_label_review.tsv) wins:
19 in 20 of the held ones were right, only worded generally.

load also writes the shop's SKU to silver_products.chain_sku where the
listing has none (the daily import never touches it).

robots.txt disallows /search, where the shop redirects delisted products:
redirects aren't followed. One request every 1.5 s; 403/425/429 stops.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import time
import unicodedata
from datetime import date
from pathlib import Path
from urllib.parse import unquote, urljoin

import httpx

from chain_site_images import KAM_TRANSLIT, PAUSE_S, STOP_STATUSES, USER_AGENT, name_key, ramstore_keys

SITEMAP = "https://ramstoredodoma.com.mk/sitemap.xml"
OUT = Path(__file__).resolve().parents[2] / "data" / "brand-catalogs" / "ramstore_products.json"
SOURCE = "ramstore"
REVIEW = Path(__file__).resolve().parent / "data" / "ramstore_label_review.tsv"

LINES = ("description", "ingredients", "shelf_life", "storage", "maker", "importer")
# some pages head each line; the heading then says which line it is
HEADINGS = {
    "опис на производ": "description", "состав": "ingredients", "состојки": "ingredients",
    "рок на употреба": "shelf_life", "начин на чување": "storage",
    "производител": "maker", "произведено од": "maker", "увозник": "importer", "дистрибутер": "importer",
}
_HEADING = re.compile(rf"^({'|'.join(HEADINGS)})\s*:\s*", re.IGNORECASE)
# YUSCII letters left in some capital-letter texts ("NEOGRANI~EN"); brackets only inside a word, "[E330]" stays
_YUSCII = {"~": "Č", "^": "Č", "[": "Š", "@": "Ž"}
_YUSCII_RE = re.compile(r"[~^](?=[A-Z])|(?<=[A-Z])[~^]|(?<=[A-Z])[\[@](?=[A-Z])")


def _text(s: str) -> str:
    s = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()
    return _YUSCII_RE.sub(lambda m: _YUSCII[m.group()], s)


def parse_description(block: str) -> dict[str, str]:
    """{line name: text} from the description's HTML; empty when it isn't in the six-line form."""
    lines = [_text(x) for x in re.split(r"<br\s*/?>|</p>", block)]
    headed = {}
    for line in lines:
        if m := _HEADING.match(line):
            headed.setdefault(HEADINGS[m.group(1).lower()], line[m.end():])
    if len(headed) >= 3:
        found = headed
    else:
        while lines and not lines[-1]:
            lines.pop()
        if len(lines) not in (5, 6):  # 5: no importer
            return {}
        found = {k: _HEADING.sub("", v) for k, v in zip(LINES, lines)}
        if found["ingredients"].upper().startswith("ВИД НА ПРОИЗВОД"):  # fresh meat: what it is, not a list
            found["product_type"] = found.pop("ingredients")
    return {k: v for k, v in found.items() if re.search(r"[^\W\d_]", v)}  # "0" and "" are fillers


def parse_page(page: str, url: str) -> dict | None:
    """The product on a shop page, or None when it isn't a product page."""
    sku = re.search(r'itemprop="sku"[^>]*>([^<]*)<', page)
    title = re.search(r'<meta property="og:title" content="([^"]*)"', page)
    if not sku or not title:
        return None
    crumbs = [_text(c) for c in re.findall(
        r'<li itemprop="itemListElement".*?<span itemprop="name">(.*?)</span>', page, re.S)]
    block = re.search(r'class="full-description"[^>]*>(.*?)</div>', page, re.S)
    image = re.search(r'<meta property="og:image" content="([^"]+)"', page)
    return {
        "url": url, "sku": sku.group(1).strip(), "name": _text(title.group(1)), "categories": crumbs,
        "image": urljoin(url, image.group(1)) if image and "default-image" not in image.group(1) else None,
        **(parse_description(block.group(1)) if block else {}),
        "raw_description": _text(block.group(1)) if block else None,
    }


def _stems(text: str) -> set[str]:
    latin = "".join(KAM_TRANSLIT.get(ch, ch) for ch in text.lower())
    latin = unicodedata.normalize("NFKD", latin).encode("ascii", "ignore").decode()
    return {w[:4] for w in re.findall(r"[a-z]{3,}", latin)} - {"bez", "ili", "kako", "dena"}


def fits(product: dict) -> bool:
    """The description is about this product: it shares a word with the name or the last category."""
    about = _stems(" ".join([product["name"], *product["categories"][-1:]]))
    return bool(about & _stems(product.get("description", "")))


def reviewed() -> dict[str, bool]:
    """SKU -> whether a person found the page's ingredients to be the product's own."""
    lines = [l.split("\t") for l in REVIEW.read_text().splitlines() if l and not l.startswith("#")]
    return {sku: verdict == "ok" for sku, verdict, *_ in lines[1:]}


def language(text: str) -> str | None:
    """'mk' for mostly Cyrillic text; cosmetics print Latin INCI names."""
    letters = re.findall(r"[^\W\d_]", text)
    return "mk" if sum("Ѐ" <= ch <= "ӿ" for ch in letters) > len(letters) / 2 else None


def save(pages: dict) -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(pages, ensure_ascii=False, indent=1))
    tmp.replace(OUT)


def fetch(limit: int | None) -> None:
    pages = json.loads(OUT.read_text()) if OUT.exists() else {}
    with httpx.Client(headers={"User-Agent": USER_AGENT}, timeout=40) as client:
        r = client.get(SITEMAP)
        r.raise_for_status()
        locs = [u for u in re.findall(r"<loc>([^<]+)</loc>", r.text)
                if (path := unquote(u.split(".com.mk/", 1)[-1])) and "/" not in path and path != "search"]
        todo = [u for u in dict.fromkeys(locs) if u not in pages][:limit]
        print(f"{len(locs)} pages in the sitemap, {len(todo)} to fetch", flush=True)
        try:
            for i, url in enumerate(todo, 1):
                time.sleep(PAUSE_S)
                try:
                    r = client.get(url)
                except httpx.HTTPError as e:  # not saved, so the next run asks again
                    print(f"  {type(e).__name__} on {url}")
                    continue
                if r.status_code in STOP_STATUSES or r.status_code >= 500:
                    print(f"  HTTP {r.status_code}: stopping")
                    break
                # a category, or a delisted product (redirect): saved as null, not asked again
                product = parse_page(r.text, url) if r.status_code == 200 else None
                pages[url] = {**product, "fetched": date.today().isoformat()} if product else None
                if i % 25 == 0:
                    save(pages)
                    print(f"  {i}/{len(todo)}", flush=True)
        finally:
            save(pages)
    products = [p for p in pages.values() if p]
    print(f"saved: {len(products)} products, {sum('ingredients' in p for p in products)} with ingredients -> {OUT}")


def load(apply: bool) -> None:
    import db

    products = [p for p in json.loads(OUT.read_text()).values() if p]
    by_key = {name_key(p["name"]): p for p in products}
    with db.connect() as conn, conn.cursor() as cur:
        cur.execute(
            """select l.gold_product_id::text, r.raw_string, r.silver_product_id::text from raw_products r
               join chains c on c.id = r.chain_id
               join silver_products_gold_product l on l.silver_product_id = r.silver_product_id
               where c.slug = 'ramstore' order by r.last_seen desc""")
        matched: dict[str, dict] = {}
        skus: dict[str, str] = {}  # SKU -> the latest listing of that name
        for gold_id, raw, silver_id in cur.fetchall():
            product = next((by_key[k] for k in ramstore_keys(raw) if k in by_key), None)
            if product and product.get("sku"):
                skus.setdefault(product["sku"], silver_id)
            if product and "ingredients" in product:
                matched.setdefault(gold_id, product)  # the latest listing's page
        verdict = reviewed()
        held = {p["url"]: p for p in matched.values() if not verdict.get(p["sku"], fits(p))}
        rows = {g: p for g, p in matched.items() if p["url"] not in held}
        for p in held.values():
            print(f"  held back: {p['name']}  <-  {p.get('description', '(no description)')[:80]}")
        if apply:
            for gold_id, p in rows.items():
                cur.execute(
                    """insert into product_label_data (gold_product_id, source, source_url, found,
                           ingredients_text, ingredients_lang, fields)
                       values (%s, %s, %s, true, %s, %s, %s)
                       on conflict (gold_product_id, source) where gold_product_id is not null
                       do update set source_url = excluded.source_url, found = true,
                         ingredients_text = excluded.ingredients_text, ingredients_lang = excluded.ingredients_lang,
                         fields = excluded.fields, fetched_at = now()""",
                    (gold_id, SOURCE, p["url"], p["ingredients"], language(p["ingredients"]),
                     json.dumps(p, ensure_ascii=False)))
            # a page a later review found wrong
            cur.execute("delete from product_label_data where source = %s and source_url = any(%s)", (SOURCE, list(held)))
            cur.executemany(
                """update silver_products s set chain_sku = %(sku)s where s.id = %(id)s and s.chain_sku is null
                   and not exists (select 1 from silver_products o where o.chain_id = s.chain_id and o.chain_sku = %(sku)s)""",
                [{"sku": sku, "id": silver_id} for sku, silver_id in skus.items()])
            conn.commit()
        print(f"{len(skus)} listings with a shop SKU")
        print(f"{'loaded' if apply else 'would load'} {len(rows)} gold products, held back {len(held)} pages, "
              f"from {len(products)} shop products")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="command", required=True)
    sub.add_parser("fetch").add_argument("--limit", type=int)
    sub.add_parser("load").add_argument("--apply", action="store_true")
    args = ap.parse_args()
    if args.command == "fetch":
        fetch(args.limit)
    else:
        load(args.apply)


if __name__ == "__main__":
    main()
