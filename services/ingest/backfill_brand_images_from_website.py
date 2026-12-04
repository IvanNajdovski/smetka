#!/usr/bin/env python3
"""
Backfills brands.logoUrl from a brand's ALREADY-STORED website_url — a
different, narrower job than brand_logos.py's --global-only path, which
starts from nothing and has to LLM-guess a domain first AND only ever
tries the small Google-favicon endpoint or (for globals) a site's
og:image. Here the domain is already trusted (598 brands have website_url
set), so this needs no domain-guessing LLM call at all: fetch the stored
page directly and look for a real, dedicated logo image on it.

**Scope, per the user's own live corrections, 2026-09-09** (this
script's first cut just reused og:image the way brand_logos.py's
--global-only path does, and that turned out wrong for this specific
ask): "images should be the brand name only" / "get images that have the
brand name and it isn't cut off" / "just high rez of the logo name" — the
target is a clean, standalone LOGO/wordmark image with the FULL brand
name visible and not cropped, not a lifestyle/marketing photo or a busy
promo graphic that merely CONTAINS the brand's logo somewhere in it.
Confirmed live why this distinction matters: this script's first
og:image-based cut, run before this correction, produced real false
positives caught by eye — Alkaloid's og:image was a stale investor-
relations "Operating Results" financial chart with a small logo in the
corner; "Stitch" (a product line sold at a stationery chain) resolved to
the CHAIN's own "ГРАФОТЕКС" logo, wrong brand entirely; "7 Дејс Бејк"
resolved to a busy promotional campaign graphic (a person in sunglasses,
"РАЗЧУПИ РУТИНАТА С НАГРАДИ!" text) with the logo as one small badge
among many elements. All three passed dimension + a looser "is this
about the brand" vision check — none would pass THIS version's stricter
"is this a standalone logo, full name uncropped" check. Pantene/Kraš/
STR8's og:images were genuinely fine (Kraš's og:image IS its round logo
mark; STR8's is a real product-lineup shot with a large clean wordmark
front and center) — og:image isn't always wrong, it's just not reliably
a logo, so it's now only a fallback behind dedicated logo `<img>` tags,
not the first thing tried.

**Extraction order**:
1. `<img>` elements whose class/id/alt attribute contains "logo"
   (case-insensitive) — usually the site's own header/nav brand mark,
   the most reliable real logo signal a page's markup gives directly.
   Resolved via `urllib.parse.urljoin(page_url, src)` against the page's
   OWN final url (post-redirect), not a hand-reconstructed domain — some
   website_urls are already deep product pages (e.g. an Agrokrem row
   pointing at swisslion.com.mk's own product page), and hand-
   reconstructing `https://{domain}` would silently drop that path.
2. og:image / twitter:image meta tags, as a fallback only.

**Dimension check deliberately does NOT require both width and height
above the threshold** — a real logo/wordmark is usually wide and short
(e.g. 800x200), not square, so the old "both >= 300px" rule from this
script's first cut would reject a perfectly good banner-shaped logo.
Requires only the LARGER side >= `--min-dimension` (real resolution, not
a tiny icon) and the SMALLER side >= `MIN_SECONDARY_DIMENSION` (rules out
a 1px-tall tracking-pixel-shaped image passing on width alone).

**Vision-verify is not optional here** (no --no-verify escape hatch, unlike
this script's first cut) — every one of the three real false positives
above passed a dimension check cleanly; only content judgment catches
them. Prompt explicitly requires the full brand name uncropped and
explicitly rejects "logo present but not the main subject."

Doesn't touch imageUrl (broader marketing/product photography) — that's
a separate, deliberately different asset per shared-types/brand.ts's own
`logoUrl` vs `imageUrl` split; this script only ever writes logoUrl.

Run:
    uv run backfill_brand_images_from_website.py --dry-run
    uv run backfill_brand_images_from_website.py --limit 20
    uv run backfill_brand_images_from_website.py --by-product-count
"""

import argparse
import base64
import html
import io
import time
from urllib.parse import urljoin

import httpx
from bs4 import BeautifulSoup
from PIL import Image

import db
import image_store
from llm_match import GEMINI_MODEL, GEMINI_URL, _post_with_retry, _require_gemini_key

FETCH_RETRIES = 3
MIN_DIMENSION = 300  # px, larger side — "high rez" threshold
MIN_SECONDARY_DIMENSION = 60  # px, smaller side — rules out degenerate strip-shaped images
REQUEST_DELAY_SEC = 0.3

# Facebook/Instagram CDN URLs are signed with an expiry (the `oe=` param) —
# real, confirmed live: a page's own embedded FB-hosted photo resolved as a
# candidate and would have been stored as if permanent. This codebase's own
# "store the URL, not the bytes" convention (brand_logos.py, this file)
# assumes the URL stays valid indefinitely — an expiring one is worse than
# storing nothing, since it silently breaks later rather than staying empty.
_EPHEMERAL_URL_HOSTS = ("fbcdn.net", "cdninstagram.com")


def _is_ephemeral_url(url: str) -> bool:
    return any(host in url for host in _EPHEMERAL_URL_HOSTS)

_LOGO_VERIFY_PROMPT = """\
Is this image a clean, standalone LOGO or wordmark for the brand \
"{brand}" — the kind of asset you'd use as a brand's official logo?

Answer "yes" only if ALL of these hold:
- The brand's full name/wordmark is clearly visible and NOT cropped or \
cut off at any edge of the image.
- The logo is the main subject of the image, not one small element \
inside a bigger scene.
- It reads as a real brand mark (clean background, or a proper logo \
graphic), not a lifestyle photo, a product/packshot photo, a \
promotional/ad campaign graphic with extra text or people, a website \
screenshot, a chart/report graphic, or a generic favicon/icon.
- It is actually the brand "{brand}" — not a different company/brand \
that happens to be on the same page or website (e.g. a retailer's own \
logo when {brand} is just a product line it sells).

Answer with only one word: "yes" or "no".
"""


def verify_is_logo(image_bytes: bytes, mime_type: str, brand_name: str) -> bool:
    b64 = base64.b64encode(image_bytes).decode()
    resp = _post_with_retry(
        GEMINI_URL.format(model=GEMINI_MODEL),
        headers={"x-goog-api-key": _require_gemini_key()},  # header, not ?key= — the URL (and its key) is printed in every HTTP error
        json={
            "contents": [
                {
                    "parts": [
                        {"text": _LOGO_VERIFY_PROMPT.format(brand=brand_name)},
                        {"inline_data": {"mime_type": mime_type, "data": b64}},
                    ]
                }
            ],
        },
        timeout=60,
    )
    body = resp.json()
    text = body["candidates"][0]["content"]["parts"][0]["text"].strip().lower()
    return text.startswith("yes")


def _fetch_with_retry(client: httpx.Client, url: str) -> httpx.Response | None:
    last: httpx.Response | None = None
    for attempt in range(FETCH_RETRIES):
        try:
            resp = client.get(url)
            if resp.status_code == 200:
                return resp
            last = resp
        except httpx.HTTPError:
            pass
        if attempt < FETCH_RETRIES - 1:
            time.sleep(1.5**attempt)
    return last if last is not None and last.status_code == 200 else None


def extract_logo_img_candidates(page_url: str, html_text: str) -> list[str]:
    """<img> tags whose class/id/alt mentions "logo" — the page's own
    markup pointing at its real brand mark, document order, deduped."""
    soup = BeautifulSoup(html_text, "html.parser")
    seen: set[str] = set()
    candidates: list[str] = []
    for img in soup.find_all("img"):
        haystack = " ".join(
            str(img.get(attr, "")) for attr in ("class", "id", "alt")
        ).lower()
        if "logo" not in haystack:
            continue
        src = img.get("src") or img.get("data-src")
        if not src or src.strip().startswith("data:"):
            continue
        resolved = urljoin(page_url, src.strip())
        if resolved not in seen and not _is_ephemeral_url(resolved):
            seen.add(resolved)
            candidates.append(resolved)
    return candidates


def extract_og_image_candidates(page_url: str, html_text: str) -> list[str]:
    """og:image/twitter:image, fallback only — see module docstring for
    why this isn't tried first any more."""
    soup = BeautifulSoup(html_text, "html.parser")
    seen: set[str] = set()
    candidates: list[str] = []
    for prop in ("og:image", "twitter:image", "twitter:image:src"):
        tag = soup.find("meta", attrs={"property": prop}) or soup.find("meta", attrs={"name": prop})
        if not tag or not tag.get("content"):
            continue
        resolved = urljoin(page_url, html.unescape(tag["content"].strip()))
        if resolved not in seen and not _is_ephemeral_url(resolved):
            seen.add(resolved)
            candidates.append(resolved)
    return candidates


def fetch_and_check_dimensions(
    client: httpx.Client, image_url: str, min_dimension: int, min_secondary: int
) -> httpx.Response | None:
    """Returns the fetched response if it's a real, decodable,
    high-enough-resolution image; None otherwise. Content bytes are
    reused by the caller for the vision-verify call rather than
    re-fetched."""
    resp = _fetch_with_retry(client, image_url)
    if resp is None:
        return None
    content_type = resp.headers.get("content-type", "")
    if "image" not in content_type:
        return None
    try:
        with Image.open(io.BytesIO(resp.content)) as img:
            width, height = img.size
    except Exception:  # noqa: BLE001 — not a real/decodable image
        return None
    larger, smaller = max(width, height), min(width, height)
    return resp if larger >= min_dimension and smaller >= min_secondary else None


def find_website_logo(
    client: httpx.Client,
    website_url: str,
    brand_name: str,
    min_dimension: int,
    min_secondary: int,
) -> str | None:
    resp = _fetch_with_retry(client, website_url)
    if resp is None:
        return None
    page_url = str(resp.url)
    candidates = extract_logo_img_candidates(page_url, resp.text) + extract_og_image_candidates(
        page_url, resp.text
    )
    for candidate in candidates:
        img_resp = fetch_and_check_dimensions(client, candidate, min_dimension, min_secondary)
        if img_resp is None:
            continue
        mime = img_resp.headers.get("content-type", "image/jpeg").split(";")[0]
        try:
            if verify_is_logo(img_resp.content, mime, brand_name):
                return candidate
        except Exception as e:  # noqa: BLE001 — verify call failed, don't trust the candidate blindly
            print(f"    (verify failed for {candidate}: {e})")
    return None


def brands_missing_logo(
    conn, like: str | None, limit: int | None, by_product_count: bool, min_chains: int = 0
) -> list[tuple[str, str, str]]:
    if by_product_count or min_chains:
        sql = """
            select b.id, b.canonical_name, b.website_url from brands b
            where b.website_url is not null and b.logo_url is null
              and (select count(distinct sp.chain_id) from silver_products sp where sp.brand_id = b.id) >= %s
        """
        params: list = [min_chains]
        if like:
            sql += " and b.canonical_name ilike %s"
            params.append(f"%{like}%")
        sql += """
            order by (select count(distinct sp.chain_id) from silver_products sp where sp.brand_id = b.id) desc,
                     (select count(*) from silver_products sp where sp.brand_id = b.id) desc
        """
        with conn.cursor() as cur:
            cur.execute(sql, params)
            rows = [(str(bid), name, url) for bid, name, url in cur.fetchall()]
        return rows[:limit] if limit else rows

    sql = "select id, canonical_name, website_url from brands where website_url is not null and logo_url is null"
    params: list[str] = []
    if like:
        sql += " and canonical_name ilike %s"
        params.append(f"%{like}%")
    sql += " order by canonical_name"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        rows = [(str(bid), name, url) for bid, name, url in cur.fetchall()]
    return rows[:limit] if limit else rows


def write_logo(conn, brand_id: str, logo_url: str) -> None:
    stored = image_store.store_logo("brands", brand_id, "logo", logo_url)  # downloaded, never hotlinked
    if not stored:
        return
    with conn.cursor() as cur:
        cur.execute("update brands set logo_url = %s where id = %s", (stored, brand_id))


def run(
    like: str | None,
    limit: int | None,
    dry_run: bool,
    by_product_count: bool,
    min_dimension: int,
    min_secondary: int,
    min_chains: int = 0,
) -> None:
    with db.connect() as conn, httpx.Client(
        timeout=15, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0"}
    ) as client:
        targets = brands_missing_logo(conn, like, limit, by_product_count, min_chains)
        print(f"{len(targets)} brand(s) with a website_url but no logo_url")
        if not targets:
            return

        if dry_run:
            for bid, name, url in targets[:20]:
                print(f"  {name!r} -> {url}")
            if len(targets) > 20:
                print(f"  ... and {len(targets) - 20} more")
            return

        found = 0
        t0 = time.time()
        for i, (bid, name, url) in enumerate(targets, start=1):
            try:
                logo_url = find_website_logo(client, url, name, min_dimension, min_secondary)
            except Exception as e:  # noqa: BLE001
                print(f"  [{i}/{len(targets)}] {name!r} ERROR: {e}")
                logo_url = None
            if logo_url:
                write_logo(conn, bid, logo_url)
                conn.commit()
                found += 1
                print(f"  [{i}/{len(targets)}] {name!r} -> {logo_url}")
            else:
                print(f"  [{i}/{len(targets)}] {name!r} -> no verified logo found")
            time.sleep(REQUEST_DELAY_SEC)

            if i % 25 == 0:
                elapsed = time.time() - t0
                rate = i / elapsed if elapsed else 0
                eta_min = (len(targets) - i) / rate / 60 if rate else float("inf")
                print(
                    f"  -- progress: {i}/{len(targets)}, found={found} "
                    f"({elapsed:.0f}s elapsed, ~{eta_min:.0f}min remaining)"
                )

        print(f"\ndone — {found}/{len(targets)} brand(s) got a real verified logo")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--like", help="only process canonical_names containing this substring")
    parser.add_argument("--limit", type=int, help="only process the first N matching brands")
    parser.add_argument("--dry-run", action="store_true", help="print targets, no fetching or writes")
    parser.add_argument(
        "--by-product-count", action="store_true",
        help="process brands highest-product-count-first instead of alphabetically",
    )
    parser.add_argument(
        "--min-dimension", type=int, default=MIN_DIMENSION,
        help="minimum size in px on the LARGER side to accept an image as high-res",
    )
    parser.add_argument(
        "--min-secondary-dimension", type=int, default=MIN_SECONDARY_DIMENSION,
        help="minimum size in px on the SMALLER side (rules out degenerate strip-shaped images)",
    )
    parser.add_argument(
        "--min-chains", type=int, default=0,
        help="only brands sold at this many chains or more (most chains first)",
    )
    args = parser.parse_args()
    run(args.like, args.limit, args.dry_run, args.by_product_count, args.min_dimension,
        args.min_secondary_dimension, args.min_chains)
