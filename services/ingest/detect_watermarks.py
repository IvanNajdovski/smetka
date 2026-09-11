#!/usr/bin/env python3
"""
Watermark detection for image-search-sourced product images
(match_image_search.py) — added 2026-09-06 after a real, visible example
was spotted by eye during spot-checking: a real Becutan product photo
scraped from zegin.com.mk (a real MK pharmacy site, already known to
this codebase from the pharmacy-chains build-order note) carries a
diagonal, repeated "ZEGIN" watermark stamped across the whole image —
correct product, wrong-looking asset for a price-comparison app to show
as if it were a clean packshot.

Uses Gemini's vision input (inline_data image + text prompt) — the same
REST endpoint/auth llm_match.py's call_gemini() already uses for text,
just with an image part added. Reuses GEMINI_URL/GEMINI_MODEL/
_require_gemini_key/_post_with_retry directly rather than duplicating
them.

Run:
    uv run detect_watermarks.py --brand Бекутан            # report only
    uv run detect_watermarks.py --brand Бекутан --clear     # null out flagged rows' image_url
"""

import argparse
import base64

import httpx

import db
from llm_match import GEMINI_MODEL, GEMINI_URL, _post_with_retry, _require_gemini_key

_WATERMARK_PROMPT = """\
Does this product image have a visible watermark, logo overlay, or \
repeated text/pattern stamped across it by a THIRD-PARTY WEBSITE (e.g. \
a retailer or pharmacy site's own name/logo tiled diagonally across the \
photo) — NOT text or graphics that are part of the product's own \
packaging design?

Answer with only one word: "yes" or "no".
"""


def detect_watermark(image_bytes: bytes, mime_type: str) -> bool:
    b64 = base64.b64encode(image_bytes).decode()
    resp = _post_with_retry(
        GEMINI_URL.format(model=GEMINI_MODEL),
        params={"key": _require_gemini_key()},
        json={
            "contents": [
                {
                    "parts": [
                        {"text": _WATERMARK_PROMPT},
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


def rows_with_images(conn, brand_name: str) -> list[tuple[str, str, str, str]]:
    """[(id, table, text, image_url), ...]"""
    with conn.cursor() as cur:
        cur.execute("select id from brands where canonical_name = %s", (brand_name,))
        row = cur.fetchone()
        if not row:
            return []
        bid = str(row[0])
        cur.execute(
            "select id, raw_string, image_url from silver_products where brand_id = %s and image_url is not null",
            (bid,),
        )
        rows = [(str(rid), "silver_products", text, url) for rid, text, url in cur.fetchall()]
        cur.execute(
            "select id, canonical_name, image_url from catalog_products where brand_id = %s and image_url is not null",
            (bid,),
        )
        rows += [(str(rid), "catalog_products", text, url) for rid, text, url in cur.fetchall()]
    return rows


def run(brand_name: str, clear: bool) -> None:
    with db.connect() as conn:
        rows = rows_with_images(conn, brand_name)
        print(f"{len(rows)} row(s) with an image to check")

        flagged = 0
        with httpx.Client(headers={"User-Agent": "Mozilla/5.0"}, timeout=20, follow_redirects=True) as client:
            for rid, table, text, url in rows:
                try:
                    resp = client.get(url)
                    resp.raise_for_status()
                    mime = resp.headers.get("content-type", "image/jpeg").split(";")[0]
                    has_watermark = detect_watermark(resp.content, mime)
                except Exception as e:  # noqa: BLE001
                    print(f"  SKIP (fetch/detect failed) {text!r}: {e}")
                    continue
                if has_watermark:
                    flagged += 1
                    print(f"  WATERMARKED: {text!r} -> {url}")
                    if clear:
                        with conn.cursor() as cur:
                            cur.execute(f"update {table} set image_url = null where id = %s", (rid,))
                        conn.commit()

        print(f"\n{flagged}/{len(rows)} image(s) flagged as watermarked" + (" and cleared" if clear else ""))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--brand", required=True)
    parser.add_argument("--clear", action="store_true", help="null out image_url for flagged rows")
    args = parser.parse_args()
    run(args.brand, args.clear)
