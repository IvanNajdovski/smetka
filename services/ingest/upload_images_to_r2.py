#!/usr/bin/env python3
"""
Uploads the locally stored images to Cloudflare R2 and, with
--rewrite-urls, points the database at the R2 copies.

Sources and the keys they get:
    data/uploads/brands/<id>-{logo|image}[-<hash>].<ext>  -> brands/<same name>
    data/uploads/chains/<id>-{logo|image}[-<hash>].<ext>  -> chains/<same name>
    data/uploads/manufacturers/<id>-logo-<hash>.<ext>      -> manufacturers/<same name>
                                                 (download_remote_logos.py)
    data/uploads/products/<gold id>-<hash>[-thumb].webp     -> products/<same name>  (uploaded on /admin)
    data/gold_product_images/<image id>.<ext> -> products/<image id>-<hash>.webp
                                                 products/<image id>-<hash>-thumb.webp
    (image id = gold_product_images.id; a gold product can have several)

Every key carries a fingerprint of the file's content (the admin upload
names brand and chain files that way; files from before 2026-11-11 have
none and are never rewritten in place), so a changed image gets a new key
and URL. That is what makes the year-long `immutable` cache header safe.
The services/api admin upload also copies its files to R2 itself.

Product images are re-encoded to WebP on the way up, twice: the full
image (longest side 1600 px) and a list thumbnail (320 px). The database
only holds the full image's URL; the thumbnail is the same URL with
`.webp` replaced by `-thumb.webp`, the same suffix the admin
upload gives brand and chain files. Brand and chain files were
already sized by the admin upload and go up unchanged. SVGs are never
re-encoded.

Needs CLOUDFLARE_R2_ACCOUNT_ID, CLOUDFLARE_R2_ACCESS_KEY_ID,
CLOUDFLARE_R2_SECRET_ACCESS_KEY, CLOUDFLARE_R2_BUCKET_NAME and
CLOUDFLARE_R2_PUBLIC_BASE_URL in .env (see .env.example).

Idempotent: a key that already exists in the bucket is skipped unless
--force. Nothing is written without --apply; --rewrite-urls only touches
rows whose object is confirmed in the bucket, and logs every old value
to data/logs/r2_url_rewrite_<timestamp>.json so it can be undone.

Run:
    uv run upload_images_to_r2.py                 # list what would go up
    uv run upload_images_to_r2.py --apply
    uv run upload_images_to_r2.py --apply --rewrite-urls
"""

import argparse
import hashlib
import io
import json
import mimetypes
import os
from datetime import datetime, timezone
from pathlib import Path

import boto3
from PIL import Image

import db
from gold_images import replace_gold_image_url

ROOT = Path(__file__).resolve().parent / "../.."
UPLOADS_DIR = (ROOT / "data/uploads").resolve()
GOLD_DIR = (ROOT / "data/gold_product_images").resolve()
LOG_DIR = (ROOT / "data/logs").resolve()
PRODUCT_MAX_SIDE = 1600
THUMB_MAX_SIDE = 320
CACHE_CONTROL = "public, max-age=31536000, immutable"
FINGERPRINT_LENGTH = 10  # same as services/api image-storage.helpers.ts
# tables whose local /uploads/<table>/ links get pointed at R2
LOGO_COLUMNS = {"brands": ("logo_url", "image_url"), "chains": ("logo_url", "image_url"),
                "manufacturers": ("logo_url",)}
ENV_KEYS = tuple(f"CLOUDFLARE_R2_{k}" for k in (
    "ACCOUNT_ID", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY", "BUCKET_NAME", "PUBLIC_BASE_URL",
))


def to_webp(path: Path, max_side: int = PRODUCT_MAX_SIDE) -> bytes:
    with Image.open(path) as im:
        im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
        im.thumbnail((max_side, max_side))
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=85)
        return buf.getvalue()


def fingerprint(path: Path) -> str:
    """Of the source file: a re-downloaded or replaced photo gets a new key."""
    return hashlib.sha256(path.read_bytes()).hexdigest()[:FINGERPRINT_LENGTH]


def plan(products_only: bool = False) -> list[dict]:
    """Every local file with the key it gets; `image_id` and `max_side` set for products."""
    items = []
    # products/: photos uploaded on /admin (already webp with a thumbnail)
    for kind in ("products",) if products_only else ("brands", "chains", "manufacturers", "products"):
        for p in sorted((UPLOADS_DIR / kind).glob("*")):
            if p.is_file():
                items.append({"path": p, "key": f"{kind}/{p.name}", "image_id": None})
    for p in sorted(GOLD_DIR.glob("*")):
        if p.is_file():
            name = f"products/{p.stem}-{fingerprint(p)}"
            items.append({"path": p, "key": f"{name}.webp", "image_id": p.stem, "max_side": PRODUCT_MAX_SIDE})
            items.append({"path": p, "key": f"{name}-thumb.webp", "image_id": p.stem, "max_side": THUMB_MAX_SIDE})
    return items


def bucket_keys(s3, bucket: str, prefixes: set[str]) -> set[str]:
    """Every key under these prefixes, 1,000 per request (one HEAD per file
    took ~45 min for 22k keys)."""
    keys: set[str] = set()
    for prefix in prefixes:
        for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
            keys.update(o["Key"] for o in page.get("Contents", []))
    return keys


def rewrite_urls(conn, base: str, uploaded: set[str], product_keys: dict[str, str],
                 products_only: bool = False) -> list[dict]:
    """Points rows at R2 for keys confirmed in the bucket; returns the old values.
    `product_keys` maps a gold_product_images id to its full image's key;
    gold_products.image_url follows its primary image."""
    changes = []
    with conn.cursor() as cur:
        for table, cols in () if products_only else LOGO_COLUMNS.items():
            for col in cols:
                cur.execute(
                    f"select id, {col} from {table} where {col} like '/uploads/{table}/%%'"
                )
                for row_id, old in cur.fetchall():
                    key = old.removeprefix("/uploads/")
                    if key not in uploaded:
                        continue
                    new = f"{base}/{key}"
                    cur.execute(f"update {table} set {col} = %s where id = %s", (new, row_id))
                    changes.append({"table": table, "id": str(row_id), "column": col, "old": old, "new": new})
        cur.execute("select id, url from gold_product_images where url like '/uploads/products/%%'")
        for row_id, old in cur.fetchall():
            key = old.removeprefix("/uploads/")
            if key in uploaded:
                new = f"{base}/{key}"
                replace_gold_image_url(cur, str(row_id), new)
                changes.append({"table": "gold_product_images", "id": str(row_id), "column": "url", "old": old, "new": new})
        # generic_images.py's shared photos already sit on R2 under generic/
        cur.execute("select id, url from gold_product_images where source <> 'generic'")
        for row_id, old in cur.fetchall():
            key = product_keys.get(str(row_id))
            if not key or key not in uploaded or key.replace(".webp", "-thumb.webp") not in uploaded:
                continue
            new = f"{base}/{key}"
            if old == new:
                continue
            replace_gold_image_url(cur, str(row_id), new)
            changes.append({"table": "gold_product_images", "id": str(row_id), "column": "url", "old": old, "new": new})
    return changes


def run(apply: bool, force: bool, rewrite: bool, products_only: bool = False) -> None:
    items = plan(products_only)
    print(f"{len(items)} local file(s): "
          f"{sum(1 for i in items if i['key'].startswith('brands/'))} brand, "
          f"{sum(1 for i in items if i['key'].startswith('chains/'))} chain, "
          f"{sum(1 for i in items if i['key'].startswith('manufacturers/'))} manufacturer, "
          f"{sum(1 for i in items if i['key'].startswith('products/') and i['key'].endswith('-thumb.webp'))} product (each with a thumbnail)")
    if not apply:
        print("dry run — pass --apply to upload")
        return

    missing = [k for k in ENV_KEYS if not os.environ.get(k)]
    if missing:
        raise SystemExit(f"missing in .env: {', '.join(missing)}")
    bucket = os.environ["CLOUDFLARE_R2_BUCKET_NAME"]
    base = os.environ["CLOUDFLARE_R2_PUBLIC_BASE_URL"].rstrip("/")
    s3 = boto3.client(
        "s3",
        endpoint_url=f"https://{os.environ['CLOUDFLARE_R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
        aws_access_key_id=os.environ["CLOUDFLARE_R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["CLOUDFLARE_R2_SECRET_ACCESS_KEY"],
        region_name="auto",
    )

    in_bucket: set[str] = set()
    listed = set() if force else bucket_keys(s3, bucket, {i["key"].split("/")[0] + "/" for i in items})
    sent = skipped = failed = 0
    for item in items:
        key, path = item["key"], item["path"]
        try:
            if not force and key in listed:
                in_bucket.add(key)
                skipped += 1
                continue
            if item["image_id"]:
                body, ctype = to_webp(path, item["max_side"]), "image/webp"
            else:
                body = path.read_bytes()
                ctype = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
            s3.put_object(Bucket=bucket, Key=key, Body=body, ContentType=ctype, CacheControl=CACHE_CONTROL)
            in_bucket.add(key)
            sent += 1
        except Exception as e:  # one bad file must not stop the run
            failed += 1
            print(f"  FAILED {key}: {type(e).__name__}: {e}")
    print(f"uploaded {sent}, already there {skipped}, failed {failed}")

    if rewrite:
        conn = db.connect()
        product_keys = {i["image_id"]: i["key"] for i in items if i["image_id"] and not i["key"].endswith("-thumb.webp")}
        changes = rewrite_urls(conn, base, in_bucket, product_keys, products_only)
        conn.commit()
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        log = LOG_DIR / f"r2_url_rewrite_{stamp}.json"
        log.write_text(json.dumps(changes, ensure_ascii=False, indent=1))
        print(f"rewrote {len(changes)} url(s); old values in {log}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="upload (default is a dry run)")
    parser.add_argument("--force", action="store_true", help="re-upload keys already in the bucket")
    parser.add_argument("--rewrite-urls", action="store_true", help="point brands/chains/manufacturers/gold_product_images at the R2 copies")
    parser.add_argument("--products-only", action="store_true", help="gold product images only, not brands/chains/manufacturers")
    args = parser.parse_args()
    run(args.apply, args.force, args.rewrite_urls, args.products_only)
