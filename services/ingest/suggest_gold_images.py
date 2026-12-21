#!/usr/bin/env python3
"""
Queue images a person should confirm before they become product images.

Reads a review TSV in match_gold_images.py's format (gold id, name, image
URL, note), plus an optional fifth column: the silver id of the listing the
photo was found for (a search on one chain's listing, not the gold name), so
a later split of that listing queues the photo on To review > Photo checks.
Downloads each image into data/uploads/suggestions/ (what the
local admin reads), copies it to R2 as review/<file> (image_store.py; never
an image column's value) and adds a pending gold_image_suggestions row. The
admin decides on /admin/to-review, Images tab: accepting stores the file as
a product image (webp, thumbnail, R2 copy) the way an upload does; either
decision deletes the local file and the review/ copy.

Skipped: a URL already suggested for that product, files that aren't a raster image or are under MIN_SIDE px.

Run:
    uv run suggest_gold_images.py ../../data/logs/images_unsure.tsv
"""

import argparse
import io
import uuid
from pathlib import Path

import httpx
from PIL import Image

import db
import image_store

SUGGESTION_DIR = Path(__file__).resolve().parents[2] / "data" / "uploads" / "suggestions"
MIN_SIDE = 200
MAX_BYTES = 10 * 1024 * 1024
FORMATS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}


def fetch_image(client: httpx.Client, url: str) -> tuple[bytes, str] | None:
    try:
        # some brand sites refuse images requested without their own page as the referrer
        r = client.get(url, timeout=30, headers={"Referer": str(httpx.URL(url).copy_with(path="/", query=None))})
        r.raise_for_status()
    except httpx.HTTPError:
        return None
    body = r.content
    if len(body) > MAX_BYTES:
        return None
    try:
        im = Image.open(io.BytesIO(body))
        im.verify()
        im = Image.open(io.BytesIO(body))
    except Exception:  # noqa: BLE001 - anything PIL can't read is not an image
        return None
    if im.format not in FORMATS or min(im.size) < MIN_SIDE:
        return None
    return body, FORMATS[im.format]


def add(path: str) -> None:
    rows = [l.rstrip("\n").split("\t") for l in open(path, encoding="utf-8") if l.strip() and not l.startswith("#")]
    SUGGESTION_DIR.mkdir(parents=True, exist_ok=True)
    added = skipped = failed = 0
    with db.connect() as conn, httpx.Client(headers={"User-Agent": "Mozilla/5.0"}, follow_redirects=True) as client:
        for gid, _name, url, *rest in rows:
            note = (rest[0] if rest else "")[:255] or None
            found_for = (rest[1].strip() if len(rest) > 1 else "") or None
            shows = (rest[2].strip() if len(rest) > 2 else "")[:300] or None
            dup = conn.execute(
                "select 1 from gold_image_suggestions where gold_product_id = %s and source_url = %s", (gid, url)
            ).fetchone()
            if dup:
                skipped += 1
                continue
            got = fetch_image(client, url)
            if not got:
                failed += 1
                print(f"  not an image or too small: {url}")
                continue
            body, ext = got
            name = f"{uuid.uuid4()}.{ext}"
            (SUGGESTION_DIR / name).write_bytes(body)
            image_store.stage_review(name, body)
            conn.execute(
                "insert into gold_image_suggestions (gold_product_id, file_name, source_url, note, found_for_silver_product_id, shows)"
                " values (%s, %s, %s, %s, %s, %s)",
                (gid, name, url, note, found_for, shows),
            )
            conn.commit()
            added += 1
    print(f"{added} suggestion(s) added, {skipped} skipped (already suggested), {failed} failed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("tsv", help="gold id, name, image URL, note[, found-for silver id[, what the photo shows: the source page's product title]] (tab-separated)")
    add(parser.parse_args().tsv)
