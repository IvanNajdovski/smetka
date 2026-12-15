#!/usr/bin/env python3
"""
Downloads every gold product image (table gold_product_images, mostly
external retailer URLs from match_gold_images.py and friends) to local
disk under ../../data/gold_product_images/<image id>.<ext>; one product can
have several.

Why a separate local-download step instead of uploading straight to R2:
R2 credentials aren't wired up yet (see services/ingest/CLAUDE.md) — this
script lets image-sourcing keep moving without blocking on that, and gives
upload_gold_images_to_r2.py a stable local source to upload from once
credentials exist, instead of re-fetching from external retailer URLs a
second time (some of which are slow/unreliable/rate-limited, and none of
which we control the lifetime of).

Idempotent: skips any image id that already has a file on disk,
regardless of extension, so re-running after new matches only fetches the
new ones.

Run:
    uv run download_gold_images.py
"""

import mimetypes
from pathlib import Path

import httpx

import db

OUT_DIR = Path(__file__).parent / "../../data/gold_product_images"
UA = "Mozilla/5.0 (compatible; smetka-image-downloader/0.1)"


def already_downloaded(image_id: str) -> bool:
    return any(OUT_DIR.glob(f"{image_id}.*"))


def guess_extension(url: str, content_type: str | None) -> str:
    # prefer the URL's own extension when it looks real (short, alpha) —
    # content-type sniffing is the fallback for extensionless/query-only URLs
    suffix = Path(url.split("?", 1)[0]).suffix.lower()
    if suffix and 1 < len(suffix) <= 5 and suffix[1:].isalpha():
        return suffix
    if content_type:
        guessed = mimetypes.guess_extension(content_type.split(";", 1)[0].strip())
        if guessed:
            return ".jpg" if guessed == ".jpe" else guessed
    return ".jpg"


def run() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    with db.connect() as conn:
        with conn.cursor() as cur:
            # generic_images.py's shared photos are already on R2, once for every product
            cur.execute("select id::text, url from gold_product_images where source <> 'generic'")
            targets = cur.fetchall()

    print(f"{len(targets)} gold product image(s)")

    downloaded = skipped = failed = 0
    with httpx.Client(headers={"User-Agent": UA}, timeout=30, follow_redirects=True) as client:
        for image_id, image_url in targets:
            if already_downloaded(image_id):
                skipped += 1
                continue
            try:
                # some brand sites refuse images requested without their own page as the referrer
                r = client.get(image_url, headers={"Referer": str(httpx.URL(image_url).copy_with(path="/", query=None))})
                r.raise_for_status()
                ext = guess_extension(image_url, r.headers.get("content-type"))
                (OUT_DIR / f"{image_id}{ext}").write_bytes(r.content)
                downloaded += 1
                print(f"  downloaded {image_id}{ext} ({len(r.content)} bytes)")
            except Exception as e:  # noqa: BLE001
                failed += 1
                print(f"  FAILED {image_id} <- {image_url}: {e}")

    print(f"\ndone — {downloaded} downloaded, {skipped} already had a local file, {failed} failed")


if __name__ == "__main__":
    run()
