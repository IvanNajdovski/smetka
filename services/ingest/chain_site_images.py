#!/usr/bin/env python3
"""
Product photos from the chains' own web shops, queued for review.

For each gold product with no image (and no pending suggestion) that a
supported chain sells, the chain's page for that listing is found from the
listing's own name, its photo downloaded into data/uploads/suggestions/ and a
gold_image_suggestions row added. Nothing becomes a product image until a
person accepts it on /admin/to-review (Images tab); the note carries the
shop's display name and the page, so the card shows what was matched.

Chains (both allow these pages in robots.txt; check again before adding one):
  kam       www.kam.com.mk/categories/<name in Latin letters>, e.g.
            "ГРОЗЈЕ ЦРНО" -> /categories/grozje-crno. The page's JSON-LD
            Product gives the name and photo; a page with no Product or no
            image is a miss. KAM has no sitemap.
  ramstore  ramstoredodoma.com.mk/<name in lowercase, words joined by "-">,
            e.g. "ОЛИВИЈА МАСЛИНКА ЦРНА 720Г" -> /оливија-маслинка-црна-720г.
            The sitemap (one request a run) says which pages exist, so a
            listing it lacks costs nothing; the page's og:image is the photo.
            /search is disallowed: never use it.

Politeness: one request every 1.5 s, User-Agent smetka-image-fetch/0.1, and a
403/425/429 stops that chain for the run. A listing checked without a photo
isn't asked again for MISS_DAYS (data/cache/chain_site_images/<chain>.json).

The photos are the chains' (often stock images they licensed): the user is
asking the chains for permission (2026-11-24); keep the source page on every
row so they can be found again.

Run:
    uv run chain_site_images.py --dry-run --limit 20        # what it would queue
    uv run chain_site_images.py --chain kam --limit 200
    uv run chain_site_images.py --since-days 7               # new gold only (daily)
    uv run chain_site_images.py --brand Краш --with-images   # one maker's lines, photos or not
"""

import argparse
import html
import json
import re
import time
import unicodedata
import uuid
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import unquote, urljoin

import httpx

import db
import image_store
from suggest_gold_images import SUGGESTION_DIR, fetch_image

ROOT = Path(__file__).resolve().parents[2]
CACHE_DIR = ROOT / "data" / "cache" / "chain_site_images"
USER_AGENT = "smetka-image-fetch/0.1"
PAUSE_S = 1.5
MISS_DAYS = 30
STOP_STATUSES = {403, 425, 429}

# Macedonian Cyrillic -> KAM's Latin page names (ѓ/ќ lose their accent)
KAM_TRANSLIT = dict(zip(
    "абвгдѓежзѕијклљмнњопрстќуфхцчџш",
    "a b v g d g e z z dz i j k l lj m n nj o p r s t k u f h c c dz s".split(),
))


def kam_slug(raw: str) -> str:
    """KAM's page name for a listing: Latin letters, every other run of
    characters one '-'."""
    latin = "".join(KAM_TRANSLIT.get(ch, ch) for ch in raw.lower())
    latin = unicodedata.normalize("NFKD", latin).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", latin).strip("-")


def name_key(text: str) -> str:
    """Letters and digits only, lowercase: a Ramstore page name and a listing
    match when their keys do (the shop drops '.', '(' and the like)."""
    return re.sub(r"[\W_]+", "", text.lower())


def ramstore_keys(raw: str) -> list[str]:
    """The listing's key, and without the price list's '(Р)' / '(P)' marker
    (Ramstore's own produce), which the web shop leaves out."""
    keys = [name_key(raw)]
    trimmed = re.sub(r"\(\s*[рp]\s*\)\s*$", "", raw.strip(), flags=re.IGNORECASE)
    if trimmed != raw.strip():
        keys.append(name_key(trimmed))
    return keys


def kam_page(text: str) -> tuple[str, str] | None:
    """(display name, image URL) from KAM's JSON-LD Product, or None."""
    for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', text, re.S):
        try:
            data = json.loads(m.group(1))
        except ValueError:
            continue
        if isinstance(data, dict) and data.get("@type") == "Product":
            images = data.get("image") or []
            if images:
                name = re.sub(r"<br\s*/?>", " ", html.unescape(data.get("name", "")))
                return re.sub(r"\s+", " ", name).strip(), images[0]
    return None


def ramstore_page(text: str, page_url: str) -> tuple[str, str] | None:
    """(display name, image URL) from a Ramstore product page, or None (no
    photo, or nopCommerce's placeholder)."""
    img = re.search(r'<meta property="og:image" content="([^"]+)"', text)
    title = re.search(r'<meta property="og:title" content="([^"]+)"', text) or re.search(r"<h1[^>]*>([^<]+)", text)
    if not img or "default-image" in img.group(1):
        return None
    name = html.unescape(title.group(1)).strip() if title else ""
    return name, urljoin(page_url, img.group(1))


class Chain:
    slug = ""
    host = ""

    def prepare(self, client: httpx.Client) -> bool:
        return True

    def page_url(self, raw: str) -> str | None:
        raise NotImplementedError

    def parse(self, text: str, page_url: str) -> tuple[str, str] | None:
        raise NotImplementedError


class Kam(Chain):
    slug = "kam"
    host = "kam.com.mk"

    def page_url(self, raw: str) -> str | None:
        s = kam_slug(raw)
        return f"https://www.kam.com.mk/categories/{s}" if s else None

    def parse(self, text: str, page_url: str) -> tuple[str, str] | None:
        return kam_page(text)


class Ramstore(Chain):
    slug = "ramstore"
    host = "ramstoredodoma.com.mk"

    def __init__(self) -> None:
        self.pages: dict[str, str] = {}

    def prepare(self, client: httpx.Client) -> bool:
        r = client.get("https://ramstoredodoma.com.mk/sitemap.xml")
        if r.status_code != 200:
            print(f"  ramstore sitemap: HTTP {r.status_code}, skipping the chain")
            return False
        for loc in re.findall(r"<loc>([^<]+)</loc>", r.text):
            path = unquote(loc.split("ramstoredodoma.com.mk/", 1)[-1]).strip("/")
            if path and "/" not in path:
                self.pages.setdefault(name_key(path), loc)
        print(f"  ramstore sitemap: {len(self.pages)} pages")
        return True

    def page_url(self, raw: str) -> str | None:
        return next((self.pages[k] for k in ramstore_keys(raw) if k in self.pages), None)

    def parse(self, text: str, page_url: str) -> tuple[str, str] | None:
        return ramstore_page(text, page_url)


CHAINS: dict[str, type[Chain]] = {"kam": Kam, "ramstore": Ramstore}


def candidates(
    conn, chain: str, since_days: int | None, limit: int, brand: str | None = None, with_images: bool = False
) -> list[tuple[str, str, str]]:
    """(gold id, gold name, listing raw text): gold with no image (or, with_images, any) and nothing
    pending, sold by the chain in the last 30 days; most chains first. brand: only gold whose brand or
    brand's maker is named so (either name, ILIKE), e.g. every Kraš line whose photos are pack artwork."""
    return conn.execute(
        """
        with gold as (
          select g.id, g.canonical_name,
                 (select count(distinct s.chain_id) from silver_products_gold_product l
                    join silver_products s on s.id = l.silver_product_id where l.gold_product_id = g.id) chains
          from gold_products g
          where (%(with_images)s or not exists (select 1 from gold_product_images i where i.gold_product_id = g.id))
            and not exists (select 1 from gold_image_suggestions x where x.gold_product_id = g.id and x.status = 'pending')
            and (%(brand)s::text is null or exists (
                  select 1 from brands b left join manufacturers m on m.id = b.manufacturer_id
                  where b.id = g.brand_id and (b.canonical_name ilike %(brand)s or b.canonical_name_en ilike %(brand)s
                                               or m.name ilike %(brand)s)))
            and (%(since)s::int is null or g.created_at > now() - make_interval(days => %(since)s::int)))
        select distinct on (gold.chains, gold.id) gold.id::text, gold.canonical_name, r.raw_string,
               l.silver_product_id::text
        from gold
        join silver_products_gold_product l on l.gold_product_id = gold.id
        join raw_products r on r.silver_product_id = l.silver_product_id
        join chains c on c.id = r.chain_id
        where c.slug = %(chain)s and r.last_seen > now() - interval '30 days'
        order by gold.chains desc, gold.id, r.last_seen desc
        limit %(limit)s
        """,
        {"chain": chain, "since": since_days, "limit": limit, "brand": brand, "with_images": with_images},
    ).fetchall()


def load_cache(chain: str) -> dict:
    path = CACHE_DIR / f"{chain}.json"
    return json.loads(path.read_text()) if path.exists() else {}


def save_cache(chain: str, cache: dict) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    (CACHE_DIR / f"{chain}.json").write_text(json.dumps(cache, ensure_ascii=False, indent=0))


def run_chain(
    conn, client: httpx.Client, chain: Chain, since_days: int | None, limit: int, dry_run: bool,
    brand: str | None = None, with_images: bool = False,
) -> None:
    rows = candidates(conn, chain.slug, since_days, limit, brand, with_images)
    print(f"{chain.slug}: {len(rows)} gold product(s){'' if with_images else ' without an image'}")
    if not rows or not chain.prepare(client):
        return
    cache = load_cache(chain.slug)
    fresh = (date.today() - timedelta(days=MISS_DAYS)).isoformat()
    queued = missed = cached = 0
    for gid, gold_name, raw, silver_id in rows:
        hit = cache.get(raw)
        if hit and not hit.get("image") and hit.get("checked", "") > fresh:
            cached += 1
            continue
        page = chain.page_url(raw)
        found = None
        if page:
            time.sleep(PAUSE_S)
            try:
                r = client.get(page)
            except httpx.HTTPError as e:  # a slow or dropped page: try it again next run
                print(f"  {type(e).__name__} on {page}")
                continue
            if r.status_code in STOP_STATUSES:
                print(f"  HTTP {r.status_code} from {chain.host}: stopping this chain")
                break
            if r.status_code == 200:
                found = chain.parse(r.text, page)
        cache[raw] = {"checked": date.today().isoformat(), "image": found[1] if found else None}
        if not dry_run and len(cache) % 25 == 0:
            save_cache(chain.slug, cache)
        if not found:
            missed += 1
            continue
        shown, image_url = found
        if conn.execute(
            "select 1 from gold_image_suggestions where gold_product_id = %s and source_url = %s", (gid, image_url)
        ).fetchone():
            continue  # already suggested once (a rejected photo isn't offered again)
        note = f"{chain.host}: {shown or raw} ({page})"[:255]
        print(f"  {gold_name}  <-  {shown}")
        if dry_run:
            queued += 1
            continue
        time.sleep(PAUSE_S)
        try:
            got = fetch_image(client, image_url)
        except httpx.HTTPError:
            got = None
        if not got:
            print(f"    not an image or too small: {image_url}")
            continue
        body, ext = got
        SUGGESTION_DIR.mkdir(parents=True, exist_ok=True)
        name = f"{uuid.uuid4()}.{ext}"
        (SUGGESTION_DIR / name).write_bytes(body)
        image_store.stage_review(name, body)
        conn.execute(
            # found for this listing: a later split carries the photo to its product (migration 0110)
            # the page's product title is the photo's label, unreviewed (migration 0112)
            "insert into gold_image_suggestions (gold_product_id, file_name, source_url, note, found_for_silver_product_id, shows)"
            " values (%s, %s, %s, %s, %s, left(nullif(trim(%s), ''), 300))",
            (gid, name, image_url, note, silver_id, shown),
        )
        conn.commit()
        queued += 1
    if not dry_run:
        save_cache(chain.slug, cache)
    print(f"{chain.slug}: {'would queue' if dry_run else 'queued'} {queued}, no photo {missed}, skipped (checked lately) {cached}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--chain", choices=sorted(CHAINS), action="append", help="default: every supported chain")
    parser.add_argument("--since-days", type=int, help="only gold created in the last N days")
    parser.add_argument("--limit", type=int, default=200, help="gold products per chain (default 200)")
    parser.add_argument("--dry-run", action="store_true", help="look up pages, download and write nothing")
    parser.add_argument("--brand", help="only this brand or maker (ILIKE pattern, either name: 'Краш', 'Kra%%')")
    parser.add_argument(
        "--with-images", action="store_true",
        help="products that already have photos too (a real shop photo for one shown as pack artwork)",
    )
    args = parser.parse_args()
    with db.connect() as conn, httpx.Client(
        headers={"User-Agent": USER_AGENT}, follow_redirects=True, timeout=30
    ) as client:
        for slug in args.chain or sorted(CHAINS):
            run_chain(conn, client, CHAINS[slug](), args.since_days, args.limit, args.dry_run, args.brand, args.with_images)


if __name__ == "__main__":
    main()
