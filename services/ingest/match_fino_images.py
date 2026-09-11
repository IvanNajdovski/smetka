#!/usr/bin/env python3
"""
One-off proof-of-concept for a real user request: match silver_products
rows under the "Fino" brand (cleaning/waste-management products,
services/ingest CLAUDE.md discussion 2026-09-05) against fino.eu's own
product catalog and attach real product photos.

fino.eu has no sitemap and no product-level API — its category pages
(server-rendered, no JS needed) list product cards with a slug
(`/products/{category}/{slug}/`) and a real static image
(`data-src="/media/{hash}/{filename}.png"`, confirmed live: 1278x211px
real packaging photography, not a placeholder). This script scrapes a
fixed list of category pages (found by hand off fino.eu's own nav —
there's no sitemap to discover them from), then asks an LLM to match
each silver_products row's Macedonian raw string against the scraped
English/regional product names+slugs (the MK market names are localized
marketing names — "Титан Флекс" for "Tytan Flex", etc — a straight text
match won't catch these).

**Real gap found live 2026-09-05, fixed same session**: the category
pages' own product-card carousel only shows a small curated "featured"
subset (19 products total across all 13 category pages) — a real
product the user pointed at directly (green-life-easy-pack-35l-22pcs)
wasn't in that set at all. Its own individual product PAGE, though,
carries a "related products" section listing several sibling slugs
(including sizes never seen on any category page — premium-handles-10l/
20l, easy-pack-35l) that the category-carousel crawl alone would never
discover. Fixed by making scrape_fino_catalog() a real BFS crawl: seed
with the category pages, but also follow every `/products/{cat}/{slug}/`
link found on ANY fetched page (category or product) until no new URLs
turn up, fetching each individual product page for its own dedicated
hero image (identified as the first `swiper-lazy` image on the page that
carries a real `alt` — the related-products carousel's own thumbnails
have no `alt` attribute at all, confirmed live) and its exact name+size
from `<title>` (e.g. "Green Life Easy Pack 35L 22PCS" — more precise
than `<h1>`, which drops the size).

Images are stored as the live fino.eu URL directly, not downloaded and
re-hosted — same "store the URL, not the bytes" pattern
products.imageUrl/brands.logoUrl already use for every other
automated/external image source in this codebase.

Run:
    uv run match_fino_images.py --dry-run
    uv run match_fino_images.py --provider openrouter
"""

import argparse
import json
import re

import db
from llm_match import _PROVIDERS

FINO_CATEGORY_PATHS = [
    "products-solutions/waste-management/draw-tape/",
    "products-solutions/waste-management/tie-handles/",
    "products-solutions/waste-management/flat-top/",
    "products-solutions/waste-management/wave-top/",
    "products-solutions/cooking-food-packaging/aluminum-foil/",
    "products-solutions/cooking-food-packaging/baking-paper/",
    "products-solutions/cooking-food-packaging/roasting-bags/",
    "products-solutions/cooking-food-packaging/food-bags/",
    "products-solutions/cooking-food-packaging/cling-film/",
    "products-solutions/cooking-food-packaging/ice-cube-bags/",
    "products-solutions/cleaning-and-hygiene/sponges/",
    "products-solutions/cleaning-and-hygiene/wipes/",
    "products-solutions/cleaning-and-hygiene/gloves/",
]

FINO_BASE = "https://fino.eu/"

# individual product pages confirmed real by the user directly but not
# reliably reachable by crawling — "related products" widgets don't
# reciprocally link every sibling, so a product page like this one can be
# a genuine orphan in the site's own link graph. Seeded explicitly rather
# than assumed discoverable.
FINO_SEED_PRODUCT_PATHS = [
    "products/waste-management/green-life-easy-pack-35l-22pcs/",
    # a whole product LINE the crawl never found at all — confirmed live:
    # power-120l-10pcs's own related-products list links only to Easy
    # Pack/Premium Handles siblings, not its own 90L/160L siblings; those
    # two were found by pattern-guessing off the 120L slug, not crawling.
    "products/waste-management/power-120l-10pcs/",
    "products/waste-management/power-90l-10pcs/",
    "products/waste-management/power-160l-10pcs/",
]

# real, hand-confirmed mismatches (see this session's live investigation
# 2026-09-05): these silver_products rows carry "Fino" in canonicalName
# purely from a brand-resolution bug upstream — their raw_string is
# genuinely Pedigree dog food/treats, not Fino at all ("ДЕНТА СТАПЧИЊА ЗА
# КУЧИЊА ПЕДИГРИ" etc, no "Фино" anywhere in the raw text). Excluded from
# matching outright rather than left for the LLM to (hopefully) reject —
# the brand itself is flagged via checkRelatedProducts for a human to fix
# the underlying mismerge separately; this script only attaches images.
KNOWN_BRAND_MISMATCH_RAW_SUBSTRINGS = ["ПЕДИГРИ"]

_SYSTEM_PROMPT = """\
You match Macedonian retail product listings for the cleaning/waste-\
management brand "Fino" against that brand's own English-language global \
product catalog (scraped from fino.eu). MK market products use localized \
marketing names that are phonetic/translated versions of the global name \
(e.g. "Титан Флекс" is "Tytan Flex", "Грин Лајф" is "Green Life") — use \
your knowledge of Macedonian and these product lines to recognize this, \
don't just string-match.

Match ONLY when you're confident it's the same real product (same product \
line/variant AND same size/pack-count where both are known) - a wrong \
image is worse than no image. If a listing has no confident match, return \
null for it.

Respond ONLY with JSON:
{"matches": [{"id": "...", "slug": "..." or null}]}
Every input id must appear exactly once in the output. "slug" must be \
copied exactly from the CATALOG list given to you, or null.
"""


_PRODUCT_LINK_RE = re.compile(r'href="/products/([a-z0-9-]+/[a-z0-9-]+)/"')
# Real finding live 2026-09-05: fino.eu uses at least TWO different
# product-page templates, not one. Template A (e.g. green-life-easy-pack-
# 35l-22pcs) has a real hero <img class="swiper-lazy" ... alt="Name"
# data-src="/media/...">, distinguishable from the related-products
# carousel's own thumbnails (which have NO alt attribute at all — confirmed
# live). Template B (e.g. easy-pack-60l-20pcs) has no such hero <img> —
# its real packaging photos (front/back-of-pack shots, confirmed by
# filename) only appear inside a "Use" lightbox gallery as
# <a class="swiper-slide swiper-lazy bg-img" data-background="/media/...">.
# Try A first, fall back to B's first gallery image — don't assume every
# product page shares one template just because two of them happened to.
_HERO_IMG_RE = re.compile(r'<img\s+class="swiper-lazy"[^>]*\salt="([^"]+)"[^>]*\sdata-src="(/media/[^"]+\.(?:png|jpg|jpeg|webp))"')
_GALLERY_IMG_RE = re.compile(r'class="swiper-slide swiper-lazy bg-img[^"]*"[^>]*\sdata-background="(/media/[^"]+\.(?:png|jpg|jpeg|webp))"')
_TITLE_RE = re.compile(r"<title>(.*?)</title>", re.DOTALL)
MAX_PAGES = 300  # safety cap against a runaway crawl, not expected to be hit


def scrape_fino_catalog() -> list[dict]:
    """[{slug, name, image_url}, ...] — a real BFS crawl, not just the
    13 category pages: those only show a small curated "featured" subset
    (verified live, 19 products total) — a real product a user pointed at
    directly wasn't in it at all, but WAS reachable via another product's
    own "related products" list. So every `/products/{cat}/{slug}/` link
    found on ANY fetched page (category or product) gets queued and
    fetched too, until no new URLs turn up. Plain static HTML throughout,
    no JS rendering needed (confirmed live: data-src/title are both
    present in the raw server response)."""
    import httpx

    catalog: dict[str, dict] = {}
    seen: set[str] = set()
    queue: list[str] = list(FINO_CATEGORY_PATHS) + list(FINO_SEED_PRODUCT_PATHS)

    with httpx.Client(headers={"User-Agent": "Mozilla/5.0"}, timeout=30, follow_redirects=True) as client:
        while queue and len(seen) < MAX_PAGES:
            path = queue.pop(0)
            if path in seen:
                continue
            seen.add(path)
            resp = client.get(FINO_BASE + path)
            if resp.status_code != 200:
                print(f"  WARN: {path} -> {resp.status_code}")
                continue
            html = resp.text

            for slug in _PRODUCT_LINK_RE.findall(html):
                product_path = f"products/{slug}/"
                if product_path not in seen:
                    queue.append(product_path)

            # only extract a hero image + name when we're looking at the
            # PRODUCT'S OWN page (path starts with "products/", not
            # "products-solutions/" — the category listing pages don't
            # have a single product's hero image, only carousel thumbs).
            if path.startswith("products/"):
                slug = path[len("products/"):].rstrip("/")
                title_m = _TITLE_RE.search(html)
                title = title_m.group(1).strip() if title_m else None
                hero = _HERO_IMG_RE.search(html)
                if hero:
                    catalog[slug] = {
                        "slug": slug,
                        "name": title or hero.group(1).strip(),
                        "image_url": FINO_BASE.rstrip("/") + hero.group(2),
                    }
                    continue
                gallery_paths = _GALLERY_IMG_RE.findall(html)
                # Real bug found live 2026-09-05: taking the gallery's
                # FIRST image blindly gave three different Easy Pack
                # SIZES (35L/60L/120L) the exact same image — a generic
                # "compare all sizes" chart shared verbatim across every
                # size variant's page template, not a real per-size
                # photo. Each size's own front/pack-shot IS present in the
                # same gallery (confirmed live, one call per size), just
                # not first — prefer it, and skip the shared comparison-
                # chart/group-photo images outright even as a fallback,
                # since they're known non-differentiating. The exact
                # filename pattern for "this size's own photo" isn't even
                # consistent WITHIN one product line: Fino's "Power" line
                # uses "-front.jpg" for 120L, "-packshots.jpg" for 160L,
                # and has no front shot AT ALL for 90L (only "-back.jpg"/
                # "-back-side.jpg") — confirmed live comparing all three
                # sizes' own galleries. GENERIC_IMAGE_KEYWORDS is checked
                # in priority order so a real per-size photo always beats
                # a shared claim/group graphic, and "back" still beats
                # nothing at all when no front/packshot exists.
                for keyword in ("front-pack", "front_pack", "front", "packshot", "back"):
                    match = next((p for p in gallery_paths if keyword in p), None)
                    if match:
                        best_path = match
                        break
                else:
                    non_generic = [p for p in gallery_paths if "claim" not in p and "group-photo" not in p]
                    best_path = non_generic[0] if non_generic else (gallery_paths[0] if gallery_paths else None)
                if best_path and title:
                    catalog[slug] = {
                        "slug": slug,
                        "name": title,
                        "image_url": FINO_BASE.rstrip("/") + best_path,
                    }
    return list(catalog.values())


def fino_brand_id(conn) -> str | None:
    with conn.cursor() as cur:
        cur.execute("select id from brands where canonical_name = 'Fino'")
        row = cur.fetchone()
        return str(row[0]) if row else None


def target_rows(conn, brand_id: str) -> list[tuple[str, str, str]]:
    """[(id, canonical_name, raw_string), ...] — Fino-brand silver_products
    rows with no image yet, excluding known brand-mismatch rows (see
    module docstring)."""
    with conn.cursor() as cur:
        cur.execute(
            "select id, canonical_name, raw_string from silver_products where brand_id = %s and image_url is null",
            (brand_id,),
        )
        rows = cur.fetchall()
    return [
        (str(rid), name, raw)
        for rid, name, raw in rows
        if not any(bad in raw for bad in KNOWN_BRAND_MISMATCH_RAW_SUBSTRINGS)
    ]


def build_match_prompt(targets: list[tuple[str, str, str]], catalog: list[dict]) -> str:
    lines = ["FINO.EU CATALOG:"]
    for entry in catalog:
        lines.append(f'- slug="{entry["slug"]}" name={entry["name"]!r}')
    lines.append("")
    lines.append("MK LISTINGS TO MATCH:")
    for rid, name, raw in targets:
        lines.append(f'- id="{rid}" canonical={name!r} raw={raw!r}')
    return "\n".join(lines)


def parse_match_response(text: str) -> list[tuple[str, str | None]]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    return [(m["id"], m.get("slug")) for m in payload["matches"]]


def write_image(conn, silver_product_id: str, image_url: str) -> None:
    with conn.cursor() as cur:
        cur.execute("update silver_products set image_url = %s where id = %s", (image_url, silver_product_id))


def flag_brand_for_review(conn, brand_id: str) -> None:
    with conn.cursor() as cur:
        cur.execute("update brands set check_related_products = true where id = %s", (brand_id,))


def run(provider: str, dry_run: bool = False) -> None:
    caller = _PROVIDERS[provider]
    print("Scraping fino.eu category pages...")
    catalog = scrape_fino_catalog()
    print(f"  {len(catalog)} product(s) found across {len(FINO_CATEGORY_PATHS)} category page(s)")

    with db.connect() as conn:
        brand_id = fino_brand_id(conn)
        if not brand_id:
            print("No 'Fino' brand row found.")
            return

        targets = target_rows(conn, brand_id)
        print(f"{len(targets)} silver_products row(s) targeted (mismatched Pedigree rows excluded)")
        if not targets:
            return

        prompt = build_match_prompt(targets, catalog)
        if dry_run:
            print("\n--- match request ---")
            print(prompt)
            return

        print(f"Matching via {provider}...")
        results = parse_match_response(caller(prompt, _SYSTEM_PROMPT))
        by_slug = {e["slug"]: e for e in catalog}
        ids_in_batch = {rid for rid, _, _ in targets}

        matched = skipped = 0
        for rid, slug in results:
            if rid not in ids_in_batch:
                continue  # hallucinated id — skip, don't guess
            if not slug or slug not in by_slug:
                skipped += 1
                continue
            write_image(conn, rid, by_slug[slug]["image_url"])
            matched += 1
        conn.commit()
        print(f"done — {matched} matched and written, {skipped} left unmatched (no confident match)")

        # real mismatch found live this session (see module docstring) —
        # flag the brand for a human to review/fix the underlying
        # brand-resolution error, independent of this script's own image
        # matching.
        flag_brand_for_review(conn, brand_id)
        conn.commit()
        print("Flagged 'Fino' brand for review (check_related_products = true) — see module docstring for why.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    run(args.provider, args.dry_run)
