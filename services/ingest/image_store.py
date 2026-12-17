"""Images are never hotlinked: every image the site shows is a copy on R2
(img.smetka.mk), and the database refuses any other URL in an image column
(migration 0093's checks).

- A confident match goes straight to its place, downloaded first:
  `gold_images.add_gold_image()` fetches an outside URL (`fetch_image()`)
  and stores it under products/ (`store_product_image()`) before the row is
  written; logo writers pass the found URL through `store_logo()`.
- An unsure match waits for review: the suggestion scripts write the file
  to data/uploads/suggestions/ (what the local admin reads) and copy it to
  R2 under review/ with `stage_review()`. Accepting it in To review moves it
  to products/ (brands/ for logos); either decision deletes the review copy.

Needs the CLOUDFLARE_R2_* settings in .env (see .env.example).
"""

import hashlib
import io
import os

import httpx
from PIL import Image

PRODUCT_MAX_SIDE = 1600
THUMB_MAX_SIDE = 320
FINGERPRINT_LENGTH = 10  # same as services/api image-storage.helpers.ts
CACHE_CONTROL = "public, max-age=31536000, immutable"
MAX_BYTES = 15 * 1024 * 1024
MIN_SIDE = 150
FORMATS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}
REVIEW_PREFIX = "review/"
CONTENT_TYPES = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp", "svg": "image/svg+xml", "gif": "image/gif"}

_s3 = None


def public_base() -> str:
    return os.environ.get("CLOUDFLARE_R2_PUBLIC_BASE_URL", "").rstrip("/")


def is_own_url(url: str) -> bool:
    """On our R2 (not its review/ area) or a local /uploads/ path: fine to store."""
    base = public_base()
    if url.startswith("/uploads/"):
        return True
    return bool(base) and url.startswith(f"{base}/") and not url.startswith(f"{base}/{REVIEW_PREFIX}")


def _client():
    global _s3
    if _s3 is None:
        import boto3  # only scripts that store images need it
        missing = [k for k in ("ACCOUNT_ID", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY", "BUCKET_NAME", "PUBLIC_BASE_URL")
                   if not os.environ.get(f"CLOUDFLARE_R2_{k}")]
        if missing:
            raise SystemExit(f"missing in .env: {', '.join('CLOUDFLARE_R2_' + k for k in missing)}")
        _s3 = boto3.client(
            "s3",
            endpoint_url=f"https://{os.environ['CLOUDFLARE_R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
            aws_access_key_id=os.environ["CLOUDFLARE_R2_ACCESS_KEY_ID"],
            aws_secret_access_key=os.environ["CLOUDFLARE_R2_SECRET_ACCESS_KEY"],
            region_name="auto",
        )
    return _s3


def _put(key: str, body: bytes, content_type: str) -> None:
    _client().put_object(Bucket=os.environ["CLOUDFLARE_R2_BUCKET_NAME"], Key=key, Body=body,
                         ContentType=content_type, CacheControl=CACHE_CONTROL)


def fetch_image(client: httpx.Client, url: str) -> tuple[bytes, str] | None:
    """The image at `url` and its extension, or None when it isn't a usable
    raster image (too big, too small, not JPEG/PNG/WebP)."""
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


def _webp(body: bytes, max_side: int) -> bytes:
    with Image.open(io.BytesIO(body)) as im:
        im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
        im.thumbnail((max_side, max_side))
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=85)
        return buf.getvalue()


def store_product_image(body: bytes, gold_product_id: str) -> str:
    """Puts a product photo on R2 as products/<gold id>-<fingerprint>.webp
    (longest side 1600 px) plus its -thumb.webp (320 px), the admin upload's
    naming, and returns the public URL to save."""
    name = f"products/{gold_product_id}-{hashlib.sha256(body).hexdigest()[:FINGERPRINT_LENGTH]}"
    _put(f"{name}.webp", _webp(body, PRODUCT_MAX_SIDE), "image/webp")
    _put(f"{name}-thumb.webp", _webp(body, THUMB_MAX_SIDE), "image/webp")
    return f"{public_base()}/{name}.webp"


def store_flyer_file(key: str, body: bytes, content_type: str) -> str:
    """Puts a chain flyer's PDF or cover on R2 under flyers/ (the key names
    the chain and the file's content hash, so it never changes) and returns
    its public URL. The web reads the PDF through its own /flyer-files/
    route, so the bucket needs no CORS rule."""
    if not key.startswith("flyers/"):
        raise ValueError(f"flyer key outside flyers/: {key}")
    _put(key, body, content_type)
    return f"{public_base()}/{key}"


def delete_flyer_file(url: str) -> None:
    """Deletes a flyer's PDF or cover from R2 (an expired or replaced
    flyer); only URLs under our flyers/ folder."""
    prefix = f"{public_base()}/flyers/"
    if not public_base() or not url.startswith(prefix):
        raise ValueError(f"not an R2 flyer URL: {url}")
    _client().delete_object(Bucket=os.environ["CLOUDFLARE_R2_BUCKET_NAME"], Key=url[len(public_base()) + 1:])


def stage_review(file_name: str, body: bytes) -> str:
    """Copies a suggestion's file to R2 as review/<file name> (unchanged)
    and returns its URL. Never saved in an image column; the admin moves it
    to its place on accept."""
    ext = file_name.rsplit(".", 1)[-1].lower()
    _put(f"{REVIEW_PREFIX}{file_name}", body, CONTENT_TYPES.get(ext, "application/octet-stream"))
    return f"{public_base()}/{REVIEW_PREFIX}{file_name}"


def store_logo(table: str, row_id: str, kind: str, url: str | None) -> str | None:
    """A confident logo (or brand picture) found on another site: downloads
    it, puts it on R2 as <table>/<id>-<kind>-<fingerprint>.<ext> (the admin
    upload's naming; SVG kept as text, odd formats as PNG) and returns the URL
    to save. None for no URL or one that isn't an image; an own URL comes
    back unchanged."""
    if not url or is_own_url(url):
        return url
    from download_remote_logos import to_file  # its format rules, one place
    try:
        with httpx.Client(headers={"User-Agent": "Mozilla/5.0"}, follow_redirects=True) as client:
            r = client.get(url, timeout=30)
            r.raise_for_status()
        body, ext = to_file(r.content)
    except Exception:  # noqa: BLE001 - unreachable or not an image: nothing to store
        print(f"  logo not stored (not an image or unreachable): {url}")
        return None
    key = f"{table}/{row_id}-{kind}-{hashlib.sha256(body).hexdigest()[:FINGERPRINT_LENGTH]}.{ext}"
    _put(key, body, CONTENT_TYPES.get(ext, "image/png"))
    return f"{public_base()}/{key}"
