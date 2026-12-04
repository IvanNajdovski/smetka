#!/usr/bin/env python3
"""
Queue brand logos and brand images a person should confirm (To review >
Brand images), the brand twin of suggest_gold_images.py.

Reads a TSV: brand id, kind (logo|image), the image (a local file or an
http(s) URL), the page it came from, note (why it's unsure). Each file is
copied into data/uploads/suggestions/ (local only: upload_images_to_r2.py
never sends that folder) and gets a pending brand_image_suggestions row.
Accepting it in the admin stores it like an upload and replaces the brand's
current logo or image; rejecting deletes the file.

Skipped: a source page already suggested for that brand and kind, files
that aren't an image or are smaller than MIN_SIDE px.

Run:
    uv run suggest_brand_images.py ../../data/logs/brand_logos_unsure.tsv

From Python: queue_brand_image(conn, brand_id, "logo", data, source_url, note).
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
MIN_SIDE = {"logo": 64, "image": 200}
MAX_BYTES = 10 * 1024 * 1024
KINDS = ("logo", "image")


def _extension(data: bytes) -> str | None:
    head = data[:512].lstrip()
    if head.startswith(b"<svg") or (head.startswith(b"<?xml") and b"<svg" in data[:2048]):
        return "svg"
    try:
        with Image.open(io.BytesIO(data)) as im:
            fmt = (im.format or "").lower()
    except Exception:
        return None
    return {"jpeg": "jpg"}.get(fmt, fmt) if fmt in ("png", "jpeg", "webp", "gif", "avif") else None


def queue_brand_image(conn, brand_id: str, kind: str, data: bytes, source_url: str, note: str | None = None) -> bool:
    """Saves the file and adds a pending suggestion; False when skipped.
    The caller commits."""
    if kind not in KINDS:
        raise ValueError(f"kind must be one of {KINDS}")
    ext = _extension(data)
    if ext is None or len(data) > MAX_BYTES:
        return False
    if ext != "svg":
        with Image.open(io.BytesIO(data)) as im:
            if max(im.size) < MIN_SIDE[kind]:
                return False
    with conn.cursor() as cur:
        cur.execute(
            "select 1 from brand_image_suggestions where brand_id = %s and kind = %s and source_url = %s",
            (brand_id, kind, source_url),
        )
        if cur.fetchone():
            return False
        SUGGESTION_DIR.mkdir(parents=True, exist_ok=True)
        name = f"brand-{uuid.uuid4()}.{ext}"
        (SUGGESTION_DIR / name).write_bytes(data)
        image_store.stage_review(name, data)
        cur.execute(
            "insert into brand_image_suggestions (brand_id, kind, file_name, source_url, note) values (%s, %s, %s, %s, %s)",
            (brand_id, kind, name, source_url, (note or None) and note[:255]),
        )
    return True


def _load(client: httpx.Client, ref: str) -> bytes | None:
    if ref.startswith(("http://", "https://")):
        try:
            r = client.get(ref, follow_redirects=True, timeout=30)
        except httpx.HTTPError:
            return None
        return r.content if r.status_code == 200 else None
    p = Path(ref)
    return p.read_bytes() if p.is_file() else None


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("tsv")
    args = ap.parse_args()
    added = skipped = 0
    conn = db.connect()
    with httpx.Client(headers={"User-Agent": "smetka-image-check/1.0"}) as client:
        for line in Path(args.tsv).read_text().splitlines():
            if not line.strip() or line.startswith("#"):
                continue
            parts = line.split("\t")
            brand_id, kind, ref, source_url = parts[:4]
            note = parts[4] if len(parts) > 4 else None
            data = _load(client, ref)
            if data and queue_brand_image(conn, brand_id, kind, data, source_url, note):
                added += 1
            else:
                skipped += 1
    conn.commit()
    print(f"queued {added}, skipped {skipped}")


if __name__ == "__main__":
    main()
