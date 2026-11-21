#!/usr/bin/env python3
"""
Generalized version of an earlier single-brand pilot (Fino) — scrapes EVERY
brand with a real `websiteUrl` (30 as of 2026-09-06, mostly manufacturer
sites: Nivea, Dove, Milka, Colgate, Nescafé, plus several MK-local ones)
and LLM-matches its product listings against that brand's silver_products
rows, same as the Fino pilot.

Deliberately NOT per-site-tuned regexes like that pilot's —
30 different sites cannot each get hand-written scraping code in one
pass. Instead a generic extraction: JSON-LD schema.org Product markup
(`<script type="application/ld+json">` with "@type": "Product") — the de
facto standard most e-commerce platforms (Shopify, WooCommerce, Magento,
etc.) emit, giving a real product name + image with no site-specific
parsing. An `og:image` + `<title>` fallback was tried and dropped — real
finding live 2026-09-06 testing 5 real sites: it mostly caught coupon
banners, recipe photos, search-result pages, and homepage logos, not
real per-SKU packshots (see this file's own git history / CLAUDE.md for
the concrete examples). JSON-LD is a much stronger signal — a page
either explicitly declares itself a product or it doesn't — so
precision matters more than yield here: a wrong image is worse than
none.

**Uses a headless browser (Playwright), a first for this codebase** —
real finding live 2026-09-06: a plain httpx fetch (same tooling every
other scraper in this repo uses) found ZERO JSON-LD Product blocks
across 8 real, diverse brand sites, not because they lack real catalogs
but because the product content is rendered client-side (React/Vue/
Angular) and never appears in the raw server HTML at all — confirmed
directly on nivea.co.uk: httpx got a shell page with no product links;
Playwright rendering the same URL found 18 real product links, and a
product page's JSON-LD (name, image, GTIN, brand, SKU — a completely
real, complete Product record) only appears post-render. Every other
scraper in this repo (services/ingest/adapters/*)
deliberately avoids this class of dependency — worth it here because the
plain-HTTP approach measurably found nothing on real sites, not a
convenience choice.

BFS-crawls same-domain links a few levels deep (capped per brand) from
the homepage, as the Fino pilot did — a homepage-
only fetch already proved insufficient there (the curated/featured-
products trap). Tolerant of total failure per brand (a gateway/market-
selector page like nivea.com, or a brand with no real catalog at all)
— reports 0 for that brand and moves on rather than raising.

Now for gold products (2026-11-17): brands with a website, the brand of
the most widely sold image-less product first; the sitemap's product pages
are read over plain HTTP first (ranked by slug words shared with our
products' English names), the browser crawl only as a fallback; each
brand's catalog is cached in data/logs/brand_catalogs/<brand id>.json.
Candidates go to a review TSV; look at every image, drop the wrong ones,
then write the rest with match_gold_images.py --apply-review.

    LLM_MATCH_GEMINI_MODEL=gemini-3.5-flash-lite uv run match_brand_website_images.py \
        --min-chains 6 --max-brands 20 --review ../../data/logs/brand_site_images.tsv
"""

import argparse
import json
import re
import time
from pathlib import Path
from urllib import robotparser
from urllib.parse import urljoin, urlparse

import httpx

from bs4 import BeautifulSoup
from playwright.sync_api import Page, TimeoutError as PlaywrightTimeoutError, sync_playwright

import db
from llm_match import _PROVIDERS

# lower than a plain-HTTP crawl would allow — a real browser
# navigation is much slower per page (real finding live: ~2-5s/page vs
# httpx's ~0.5-1s), so the same page budget would take far longer across
# 30 brands. A per-brand wall-clock cap (BRAND_TIME_BUDGET_SEC) matters
# more here than the page-count cap alone, since one slow/stuck site
# shouldn't eat the whole run's time.
MAX_PAGES_PER_BRAND = 80
BRAND_TIME_BUDGET_SEC = 420
PAGE_NAV_TIMEOUT_MS = 20000
_HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; SmetkaBot/1.0)"}

_SYSTEM_PROMPT = """\
You match Macedonian retail product listings for a specific brand \
against that brand's own scraped website catalog (name + image, in \
English or another language). MK market products may use localized \
names — use your knowledge of the brand's real product lines to \
recognize matches, don't just string-match literally.

Match ONLY when you're confident it's the same real product (same \
product line/variant AND same size/pack-count where both are known) — a \
wrong image is worse than no image. If a listing has no confident match, \
return null for it.

Respond ONLY with JSON:
{"matches": [{"id": "...", "index": <int> or null}]}
Every input id must appear exactly once. "index" is the 0-based position \
in the CATALOG list given to you, or null.
"""


def brands_with_website(conn, only_name: str | None = None) -> list[tuple[str, str, str]]:
    sql = "select id, canonical_name, website_url from brands where website_url is not null"
    params: tuple = ()
    if only_name:
        sql += " and canonical_name = %s"
        params = (only_name,)
    sql += " order by canonical_name"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return [(str(bid), name, url) for bid, name, url in cur.fetchall()]


def _extract_jsonld_products(html: str, base_url: str) -> list[dict]:
    """[{name, image_url}, ...] from any schema.org Product JSON-LD block
    on the page (handles a bare Product, or a Product nested inside an
    ItemList/graph — real sites vary in which shape they use)."""
    soup = BeautifulSoup(html, "html.parser")
    found = []
    for tag in soup.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(tag.string or "")
        except (json.JSONDecodeError, TypeError):
            continue
        candidates = data if isinstance(data, list) else [data]
        for entry in candidates:
            if not isinstance(entry, dict):
                continue
            graph = entry.get("@graph") if isinstance(entry.get("@graph"), list) else [entry]
            for node in graph:
                if not isinstance(node, dict):
                    continue
                if node.get("@type") in ("Product", ["Product"]):
                    name = node.get("name")
                    image = node.get("image")
                    if isinstance(image, list):
                        image = image[0] if image else None
                    if isinstance(image, dict):
                        image = image.get("url")
                    if name and image:
                        found.append({"name": str(name).strip(), "image_url": urljoin(base_url, str(image))})
    return found




def scrape_brand_catalog(page: Page, base_url: str) -> list[dict]:
    """BFS crawl same-domain pages from base_url using a real (headless)
    browser, extracting JSON-LD Product data post-render. Tolerant of any
    single-page failure — a nav timeout, 404, or a gateway page with no
    real content just yields nothing, not an exception. Bounded by BOTH
    MAX_PAGES_PER_BRAND and BRAND_TIME_BUDGET_SEC — a real browser
    navigation is slow enough that the page cap alone isn't a reliable
    time bound."""
    parsed_base = urlparse(base_url)
    domain = parsed_base.netloc
    seen: set[str] = set()
    queue: list[str] = [base_url]
    catalog: list[dict] = []
    start = time.time()

    while queue and len(seen) < MAX_PAGES_PER_BRAND and time.time() - start < BRAND_TIME_BUDGET_SEC:
        url = queue.pop(0)
        if url in seen:
            continue
        seen.add(url)
        try:
            # domcontentloaded, not networkidle, as the primary wait —
            # real finding live 2026-09-06: vitalia.com.mk's shop page
            # never reaches network-idle within 30s (a persistent
            # background request of some kind), and waiting on it
            # anyway meant page.content() ran on a still-empty page
            # (0 links, 0 product cards) even though the real content
            # was fully renderable well before the timeout.
            page.goto(url, timeout=PAGE_NAV_TIMEOUT_MS, wait_until="domcontentloaded")
            try:
                page.wait_for_load_state("networkidle", timeout=8000)
            except PlaywrightTimeoutError:
                pass  # best-effort only — proceed with whatever's rendered
            # Real finding live 2026-09-06, SAME site: even after DOM-
            # content-loaded + a networkidle attempt, the page had ZERO
            # links at all — its real content (including nav/product
            # links) only appears after a scroll event fires (an
            # IntersectionObserver-gated lazy-render, not just lazy-
            # loaded images). Scrolling is harmless on a page that
            # doesn't need it, so this runs unconditionally rather than
            # trying to detect which sites require it.
            for _ in range(6):
                page.mouse.wheel(0, 2000)
                page.wait_for_timeout(500)
            try:
                page.wait_for_load_state("networkidle", timeout=5000)
            except PlaywrightTimeoutError:
                pass
        except Exception:  # noqa: BLE001 — real sites 404/redirect-loop/refuse in ways worth tolerating, not crashing the whole run over
            continue
        html = page.content()

        catalog.extend(_extract_jsonld_products(html, url))

        # Priority queue, not plain BFS — real finding live 2026-09-06:
        # starting from vitalia.com.mk's top-level shop page, plain BFS
        # enumerated every sibling top-level category before going any
        # deeper (confirmed: 123 "product-ish" links found there were
        # ALL /product-category/ pages, zero /product/ detail pages),
        # so the page/time budget ran out before ever reaching a real
        # product page even though one was only 2 hops away. A URL
        # containing "/product/" (an individual item) is queued at the
        # FRONT; anything else (category/nav pages) goes to the back —
        # the crawl dives into real product pages the moment it finds
        # any, rather than exhausting the category tree breadth-first.
        for link in page.query_selector_all("a[href]"):
            href = link.get_attribute("href")
            if not href:
                continue
            full = urljoin(url, href)
            if urlparse(full).netloc != domain or full in seen:
                continue
            if "/product/" in full.lower():
                queue.insert(0, full)
            else:
                queue.append(full)

    # de-dupe by image_url
    by_image: dict[str, dict] = {}
    for p in catalog:
        by_image.setdefault(p["image_url"], p)
    return list(by_image.values())


def target_rows(conn, brand_id: str) -> list[tuple[str, str, str]]:
    """[(id, table, text), ...] — every silver_products row for this brand
    with no image yet (catalog_products was dropped 2026-09-15)."""
    with conn.cursor() as cur:
        cur.execute(
            "select id, raw_string from silver_products where brand_id = %s and image_url is null",
            (brand_id,),
        )
        rows = [(str(rid), "silver_products", raw) for rid, raw in cur.fetchall()]
    return rows


def build_match_prompt(brand_name: str, targets: list[tuple[str, str, str]], catalog: list[dict]) -> str:
    lines = [f"BRAND: {brand_name}", "", "WEBSITE CATALOG:"]
    for i, entry in enumerate(catalog):
        lines.append(f'{i}: {entry["name"]!r}')
    lines.append("")
    lines.append("MK LISTINGS TO MATCH:")
    for rid, _, text in targets:
        lines.append(f'- id="{rid}" text={text!r}')
    return "\n".join(lines)


def parse_match_response(text: str) -> list[tuple[str, int | None]]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    return [(m["id"], m.get("index")) for m in payload["matches"]]


def write_image(conn, rid: str, table: str, image_url: str) -> None:
    with conn.cursor() as cur:
        cur.execute(f"update {table} set image_url = %s where id = %s", (image_url, rid))


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


# Real bug found live 2026-09-06: Nivea has 761 unmatched rows, and
# sending all of them in one match request hit Gemini's output-token
# cap (MAX_TOKENS, 32768) trying to return a result for every one —
# the response got truncated mid-JSON and the whole match failed,
# losing every match for the brand, not just the rows past the cutoff.
# Every other LLM-batch script in this pipeline (build_silver_products.py,
# llm_match.py, categorize.py) already chunks for exactly this reason;
# this one needs it just as much, maybe more, since a single popular
# brand can have hundreds of unmatched rows.
MATCH_CHUNK_SIZE = 100


def match_brand(caller, name: str, targets: list[tuple[str, str, str]], catalog: list[dict], conn) -> int:
    matched = 0
    for chunk in _chunks(targets, MATCH_CHUNK_SIZE):
        prompt = build_match_prompt(name, chunk, catalog)
        try:
            results = parse_match_response(caller(prompt, _SYSTEM_PROMPT))
        except Exception as e:  # noqa: BLE001
            print(f"  match FAILED for a chunk of {len(chunk)}, skipping it: {e}")
            continue
        by_id = {rid: (table, text) for rid, table, text in chunk}
        for rid, idx in results:
            if rid not in by_id or idx is None or not (0 <= idx < len(catalog)):
                continue
            table, _ = by_id[rid]
            write_image(conn, rid, table, catalog[idx]["image_url"])
            matched += 1
        conn.commit()
    return matched


def run(provider: str, only_name: str | None, dry_run: bool) -> None:
    """Old silver-row mode (silver_products.image_url, which nothing shows any
    more); kept for match_image_search.py's imports. Use run_gold()."""
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        brands = brands_with_website(conn, only_name)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(user_agent=_HEADERS["User-Agent"])
            for brand_id, name, url in brands:
                targets = target_rows(conn, brand_id)
                catalog = scrape_brand_catalog(page, url) if targets else []
                if catalog and not dry_run:
                    print(name, match_brand(caller, name, targets, catalog, conn))
            browser.close()


# ---- gold products (the current mode) ----------------------------------

CATALOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs" / "brand_catalogs"
SITEMAP_PAGES = 250  # product pages fetched per brand, best-ranked first
SITEMAP_DELAY = 1.0
_PRODUCT_URL = re.compile(r"/(product|products|proizvod|proizvodi|produkt|produkte|produkti|p|item|shop)/", re.I)
_SLUG_WORD = re.compile(r"[a-z0-9]+")


def gold_brands(conn, min_chains: int, only_name: str | None = None) -> list[tuple[str, str, str, int]]:
    """Brands with a website and gold products without an image at min_chains+
    chains, the brand of the most widely sold product first."""
    rows = conn.execute("""
        with g as (select gp.id, gp.brand_id, count(distinct s.chain_id) nc
                   from gold_products gp join silver_products_gold_product l on l.gold_product_id = gp.id
                   join silver_products s on s.id = l.silver_product_id
                   where gp.image_url is null and gp.brand_id is not null group by gp.id)
        select b.id::text, b.canonical_name, b.website_url, max(g.nc)
        from g join brands b on b.id = g.brand_id
        where b.website_url is not null and g.nc >= %s and (%s::text is null or b.canonical_name = %s)
        group by b.id order by max(g.nc) desc, count(*) desc""", (min_chains, only_name, only_name)).fetchall()
    return [(bid, name, url, nc) for bid, name, url, nc in rows]


def gold_targets(conn, brand_id: str, min_chains: int) -> list[tuple[str, str, str]]:
    """[(gold id, Macedonian name, English name), ...] without an image."""
    return [(gid, mk, en or "") for gid, mk, en in conn.execute("""
        select gp.id::text, gp.canonical_name, gp.canonical_name_en
        from gold_products gp join silver_products_gold_product l on l.gold_product_id = gp.id
        join silver_products s on s.id = l.silver_product_id
        where gp.brand_id = %s and gp.image_url is null
        group by gp.id having count(distinct s.chain_id) >= %s
        order by count(distinct s.chain_id) desc""", (brand_id, min_chains))]


def _sitemap_product_urls(client: httpx.Client, base: str, rp: robotparser.RobotFileParser) -> list[str]:
    todo = list(rp.site_maps() or []) or [base + "/sitemap.xml", base + "/sitemap_index.xml",
                                           base + "/product-sitemap.xml"]
    seen, pages = set(), []
    while todo and len(seen) < 40:
        u = todo.pop(0)
        if u in seen:
            continue
        seen.add(u)
        try:
            r = client.get(u)
        except httpx.HTTPError:
            continue
        if r.status_code != 200 or "<" not in r.text[:200]:
            continue
        for loc in re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", r.text):
            (todo if loc.endswith(".xml") or "sitemap" in loc.lower() else pages).append(loc)
    return [p for p in pages if _PRODUCT_URL.search(urlparse(p).path)]


def site_catalog(brand_id: str, base: str, want: set[str], page_factory) -> list[dict]:
    """[{name, image_url, page}] from the brand's site, cached per brand in
    data/logs/brand_catalogs/. Sitemap product pages first (plain HTTP,
    JSON-LD), ranked by how many of the wanted products' words their URL
    slug shares, so a 5,000-product global site still reaches ours; the
    headless-browser crawl only when the sitemap gives nothing."""
    CATALOG_DIR.mkdir(parents=True, exist_ok=True)
    cache = CATALOG_DIR / f"{brand_id}.json"
    if cache.exists():
        return json.loads(cache.read_text())
    base = base.rstrip("/")
    if "//" not in base:
        base = "https://" + base
    rp = robotparser.RobotFileParser(base + "/robots.txt")
    try:
        rp.read()
    except Exception:  # noqa: BLE001 — no robots.txt means no rules
        pass
    catalog: list[dict] = []
    with httpx.Client(headers=_HEADERS, timeout=20, follow_redirects=True) as client:
        urls = _sitemap_product_urls(client, base, rp)
        score = lambda u: len(want & set(_SLUG_WORD.findall(urlparse(u).path.lower())))
        urls = sorted(urls, key=score, reverse=True)[:SITEMAP_PAGES]
        for u in urls:
            if not rp.can_fetch(_HEADERS["User-Agent"], u) or (catalog and score(u) == 0):
                continue
            try:
                r = client.get(u)
            except httpx.HTTPError:
                continue
            if r.status_code == 200:
                catalog += [{**p, "page": u} for p in _extract_jsonld_products(r.text, u)]
            time.sleep(SITEMAP_DELAY)
    if not catalog:
        catalog = [{**p, "page": base} for p in scrape_brand_catalog(page_factory(), base)]
    by_image: dict[str, dict] = {}
    for p in catalog:
        by_image.setdefault(p["image_url"], p)
    catalog = list(by_image.values())
    cache.write_text(json.dumps(catalog, ensure_ascii=False))
    return catalog


def run_gold(provider: str, only_name: str | None, min_chains: int, review: str, max_brands: int | None) -> None:
    """Brand-site images for gold products, written to a review TSV
    (gold id, name, image url, site product name) for match_gold_images.py
    --apply-review after every image has been looked at."""
    caller = _PROVIDERS[provider]
    with db.connect("brand-website-images") as conn, sync_playwright() as pw:
        browser, page = None, None

        def page_factory():
            nonlocal browser, page
            if page is None:
                browser = pw.chromium.launch()
                page = browser.new_page(user_agent=_HEADERS["User-Agent"])
            return page

        brands = gold_brands(conn, min_chains, only_name)[:max_brands]
        print(f"{len(brands)} brand(s) with a website and products to image at {min_chains}+ chains", flush=True)
        found = 0
        for brand_id, name, url, nc in brands:
            targets = gold_targets(conn, brand_id, min_chains)
            want = {w for _, _, en in targets for w in _SLUG_WORD.findall(en.lower()) if len(w) >= 3}
            t0 = time.time()
            catalog = site_catalog(brand_id, url, want, page_factory)
            print(f"{name} ({url}, up to {nc} chains): {len(targets)} product(s), "
                  f"{len(catalog)} on the site, {time.time() - t0:.0f}s", flush=True)
            if not catalog:
                continue
            for chunk in _chunks(targets, MATCH_CHUNK_SIZE):
                listing = [(gid, "gold", f"{mk} / {en}") for gid, mk, en in chunk]
                try:
                    results = parse_match_response(caller(build_match_prompt(name, listing, catalog), _SYSTEM_PROMPT))
                except Exception as e:  # noqa: BLE001 — one failed chunk shouldn't end the run
                    if type(e).__name__ == "DailyQuotaExhausted":
                        raise
                    print(f"  match failed for {len(chunk)}: {e}")
                    continue
                names = {gid: mk for gid, mk, _ in chunk}
                with open(review, "a") as out:
                    for gid, idx in results:
                        if gid in names and isinstance(idx, int) and 0 <= idx < len(catalog):
                            out.write(f"{gid}\t{names[gid]}\t{catalog[idx]['image_url']}\t{catalog[idx]['name']}\n")
                            found += 1
        if browser:
            browser.close()
        print(f"done: {found} candidate(s) in {review}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="gemini")
    parser.add_argument("--brand", help="only process this one brand (exact canonical_name)")
    parser.add_argument("--min-chains", type=int, default=6, help="gold products sold at this many chains or more")
    parser.add_argument("--max-brands", type=int, help="stop after this many brands")
    parser.add_argument("--review", required=True, metavar="TSV",
                        help="append candidates here; look at each, then match_gold_images.py --apply-review")
    args = parser.parse_args()
    run_gold(args.provider, args.brand, args.min_chains, args.review, args.max_brands)
