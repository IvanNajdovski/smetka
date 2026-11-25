#!/usr/bin/env python3
"""
Generic photos for loose goods (nuts and seeds by the kilo, produce, meat
at the counter, bakery): one photo of "walnut kernels" serves every gold
product sold loose by weight, whatever chain lists it.

Library: data/generic_images/<kind>/<slug>.<ext>, described by
data/generic_images/manifest.json (kind, slug, labels, where it came from,
its R2 URL once uploaded). Each photo goes to R2 once, as
generic/<kind>/<slug>-<hash>.webp plus a -thumb.webp (same sizes and
naming as products/, so the web's thumbnail rule works), and gold products
link to that URL with source 'generic'. download_gold_images.py skips
those rows, so a shared photo is never copied per product.

Only for goods sold loose or without a pack of their own: a packaged
product gets its own pack photo, never a generic one.

    uv run generic_images.py add KIND SLUG FILE --en "Walnut kernels" [--mk ...] --source "bako.mk" [--source-url URL]
    uv run generic_images.py list [KIND]
    uv run generic_images.py upload [--apply]          # needs CLOUDFLARE_R2_* in .env
    uv run generic_images.py apply TSV [--apply] [--extra]

apply's TSV: gold product id (full or the 8-character prefix), KIND/SLUG,
note; no header. Without --extra it writes only to products with no image.
"""

import argparse
import csv
import json
import os
import shutil
import sys
from pathlib import Path

import db
from gold_images import add_gold_image
from upload_images_to_r2 import CACHE_CONTROL, ENV_KEYS, PRODUCT_MAX_SIDE, THUMB_MAX_SIDE, fingerprint, to_webp

ROOT = (Path(__file__).resolve().parent / "../..").resolve()
LIB = ROOT / "data/generic_images"
MANIFEST = LIB / "manifest.json"
KINDS = ("seeds-nuts", "dried-fruit", "grains-legumes", "spices", "vegetables", "fruit",
         "meat", "fish", "bakery", "dairy", "other")
SOURCE = "generic"


def load() -> list[dict]:
    return json.loads(MANIFEST.read_text(encoding="utf-8")) if MANIFEST.exists() else []


def save(entries: list[dict]) -> None:
    LIB.mkdir(parents=True, exist_ok=True)
    entries.sort(key=lambda e: (e["kind"], e["slug"]))
    MANIFEST.write_text(json.dumps(entries, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def find(entries: list[dict], ref: str) -> dict | None:
    kind, _, slug = ref.partition("/")
    return next((e for e in entries if e["kind"] == kind and e["slug"] == slug), None)


def cmd_add(a) -> None:
    if a.kind not in KINDS:
        sys.exit(f"kind must be one of {', '.join(KINDS)}")
    src = Path(a.file)
    ext = src.suffix.lower() if src.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp") else ".jpg"
    entries = [e for e in load() if not (e["kind"] == a.kind and e["slug"] == a.slug)]
    dest = LIB / a.kind / f"{a.slug}{ext}"
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dest)
    entries.append({"kind": a.kind, "slug": a.slug, "file": str(dest.relative_to(LIB)), "label_en": a.en,
                    "label_mk": a.mk, "source": a.source, "source_url": a.source_url, "r2_url": None})
    save(entries)
    print(f"added {a.kind}/{a.slug}")


def cmd_list(a) -> None:
    for e in load():
        if not a.kind or e["kind"] == a.kind:
            print(f"{e['kind']}/{e['slug']}\t{e['label_en']}\t{e.get('label_mk') or ''}\t{e['r2_url'] or '(not uploaded)'}")


def cmd_upload(a) -> None:
    import boto3
    entries = load()
    todo = []
    for e in entries:
        path = LIB / e["file"]
        key = f"generic/{e['kind']}/{e['slug']}-{fingerprint(path)}.webp"
        if not e.get("r2_url") or not e["r2_url"].endswith("/" + key):
            todo.append((e, path, key))
    print(f"{len(entries)} photo(s), {len(todo)} to upload")
    if not a.apply or not todo:
        if todo:
            print("dry run: pass --apply to upload")
        return
    missing = [k for k in ENV_KEYS if not os.environ.get(k)]
    if missing:
        sys.exit(f"missing in .env: {', '.join(missing)}")
    base = os.environ["CLOUDFLARE_R2_PUBLIC_BASE_URL"].rstrip("/")
    s3 = boto3.client("s3", region_name="auto",
                      endpoint_url=f"https://{os.environ['CLOUDFLARE_R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
                      aws_access_key_id=os.environ["CLOUDFLARE_R2_ACCESS_KEY_ID"],
                      aws_secret_access_key=os.environ["CLOUDFLARE_R2_SECRET_ACCESS_KEY"])
    bucket = os.environ["CLOUDFLARE_R2_BUCKET_NAME"]
    for e, path, key in todo:
        for k, side in ((key, PRODUCT_MAX_SIDE), (key.replace(".webp", "-thumb.webp"), THUMB_MAX_SIDE)):
            s3.put_object(Bucket=bucket, Key=k, Body=to_webp(path, side), ContentType="image/webp",
                          CacheControl=CACHE_CONTROL)
        old = e.get("r2_url")
        e["r2_url"] = f"{base}/{key}"
        if old:
            print(f"  {e['kind']}/{e['slug']} changed: re-point gold rows from {old} by hand")
        print(f"  {e['kind']}/{e['slug']} -> {e['r2_url']}")
    save(entries)


def cmd_apply(a) -> None:
    entries = load()
    rows = [r for r in csv.reader(open(a.tsv, encoding="utf-8"), delimiter="\t") if r and r[0].strip()]
    written = skipped = 0
    with db.connect() as conn:
        for row in rows:
            gid, ref, note = row[0].strip(), row[1].strip(), (row[2] if len(row) > 2 else "")
            e = find(entries, ref)
            if not e or not e.get("r2_url"):
                print(f"  SKIP {gid[:8]}: {ref} not in the library or not uploaded")
                skipped += 1
                continue
            hit = conn.execute("select id::text, (select count(*) from gold_product_images i where i.gold_product_id = g.id) "
                               "from gold_products g where id::text like %s", (gid + "%",)).fetchall()
            if len(hit) != 1:
                print(f"  SKIP {gid}: {len(hit)} gold products match")
                skipped += 1
                continue
            full, n_images = hit[0]
            if n_images and not a.extra:
                skipped += 1
                continue
            add_gold_image(conn, full, e["r2_url"], SOURCE, e.get("source_url"))
            written += 1
            print(f"  {full[:8]} <- {ref}  {note}")
        if a.apply:
            conn.commit()
            print(f"{written} written, {skipped} skipped")
        else:
            conn.rollback()
            print(f"dry run: {written} would be written, {skipped} skipped; pass --apply")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("add")
    s.add_argument("kind"), s.add_argument("slug"), s.add_argument("file")
    s.add_argument("--en", required=True), s.add_argument("--mk"), s.add_argument("--source", required=True)
    s.add_argument("--source-url")
    s = sub.add_parser("list")
    s.add_argument("kind", nargs="?")
    s = sub.add_parser("upload")
    s.add_argument("--apply", action="store_true")
    s = sub.add_parser("apply")
    s.add_argument("tsv"), s.add_argument("--apply", action="store_true"), s.add_argument("--extra", action="store_true")
    a = p.parse_args()
    {"add": cmd_add, "list": cmd_list, "upload": cmd_upload, "apply": cmd_apply}[a.cmd](a)


if __name__ == "__main__":
    main()
