#!/usr/bin/env python3
"""
Downloads brand and manufacturer logos that still point at another site
(brand websites, Google favicons: what the website logo passes write) into
data/uploads/<table>/<id>-<kind>-<hash>.<ext>, the same names the admin
upload gives brand files, and points the row at that local copy
(/uploads/<table>/<file>, served by services/api). upload_images_to_r2.py
--apply --rewrite-urls then sends them to R2 and points the rows there.

    brands.logo_url / brands.image_url  -> data/uploads/brands/<id>-{logo|image}-<hash>.<ext>
    manufacturers.logo_url              -> data/uploads/manufacturers/<id>-logo-<hash>.<ext>

The hash is the first 10 hex characters of the file's sha256 (as in
upload_images_to_r2.py), so a changed logo gets a new key. PNG, JPEG, WebP
and GIF are kept as downloaded; SVG is kept as text; anything else Pillow
reads (ICO favicons) is converted to PNG. A download that fails or isn't an
image leaves the row alone. A row is only changed while it still holds the
URL that was downloaded. Every change is logged to
data/logs/remote_logos_<timestamp>.json.

Run:
    uv run download_remote_logos.py            # list what would be fetched
    uv run download_remote_logos.py --apply
"""
import argparse
import hashlib
import io
import json
import os
from datetime import datetime, timezone
from pathlib import Path

import httpx
from PIL import Image

import db

ROOT = Path(__file__).resolve().parent / "../.."
UPLOADS_DIR = (ROOT / "data/uploads").resolve()
LOG_DIR = (ROOT / "data/logs").resolve()
FINGERPRINT_LENGTH = 10
COLUMNS = {"brands": ("logo_url", "image_url"), "manufacturers": ("logo_url",)}
KEEP_FORMATS = {"PNG": "png", "JPEG": "jpg", "WEBP": "webp", "GIF": "gif"}


def targets(conn) -> list[tuple[str, str, str, str]]:
    """(table, id, column, url) for every logo still on another site."""
    base = os.environ.get("CLOUDFLARE_R2_PUBLIC_BASE_URL", "").rstrip("/")
    rows = []
    with conn.cursor() as cur:
        for table, cols in COLUMNS.items():
            for col in cols:
                cur.execute(f"select id, {col} from {table} where {col} ~* '^https?://'")
                for row_id, url in cur.fetchall():
                    if base and url.startswith(base + "/"):
                        continue
                    rows.append((table, str(row_id), col, url))
    return rows


def to_file(body: bytes) -> tuple[bytes, str]:
    """The bytes to store and their extension; raises if it isn't an image."""
    head = body[:1000].lstrip().lower()
    if head.startswith(b"<svg") or (head.startswith(b"<?xml") and b"<svg" in head):
        return body, "svg"
    with Image.open(io.BytesIO(body)) as im:
        im.load()
        if im.format in KEEP_FORMATS:
            return body, KEEP_FORMATS[im.format]
        buf = io.BytesIO()
        im.convert("RGBA").save(buf, "PNG")
        return buf.getvalue(), "png"


def run(apply: bool) -> None:
    conn = db.connect()
    rows = targets(conn)
    print(f"{len(rows)} remote logo(s): "
          + ", ".join(f"{t}.{c} {sum(1 for r in rows if r[0] == t and r[2] == c)}"
                      for t, cols in COLUMNS.items() for c in cols))
    if not apply:
        print("dry run — pass --apply to download")
        return

    changes, failed = [], 0
    with httpx.Client(headers={"User-Agent": "Mozilla/5.0"}, follow_redirects=True, timeout=20) as client:
        for table, row_id, col, url in rows:
            kind = "logo" if col == "logo_url" else "image"
            try:
                r = client.get(url)
                r.raise_for_status()
                body, ext = to_file(r.content)
            except Exception as e:  # one dead link must not stop the run
                failed += 1
                print(f"  FAILED {table} {row_id} {col} <- {url[:120]}: {type(e).__name__}")
                continue
            name = f"{row_id}-{kind}-{hashlib.sha256(body).hexdigest()[:FINGERPRINT_LENGTH]}.{ext}"
            folder = UPLOADS_DIR / table
            folder.mkdir(parents=True, exist_ok=True)
            (folder / name).write_bytes(body)
            new = f"/uploads/{table}/{name}"
            with conn.cursor() as cur:
                cur.execute(f"update {table} set {col} = %s where id = %s and {col} = %s", (new, row_id, url))
                if cur.rowcount:
                    changes.append({"table": table, "id": row_id, "column": col, "old": url, "new": new})
            conn.commit()

    LOG_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    log = LOG_DIR / f"remote_logos_{stamp}.json"
    log.write_text(json.dumps(changes, ensure_ascii=False, indent=1))
    print(f"saved {len(changes)}, failed {failed}; old values in {log}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="download and repoint rows (default is a dry run)")
    run(parser.parse_args().apply)
