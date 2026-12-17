"""Archive every current promotional flyer (леток / каталог) each chain lists
on its own website into chain_flyers, for the web home page. `position`
keeps the page's order (0 = the main one, e.g. Spar's national catalog
before its town catalogs); expired ones (valid_to before today, or a Zito
link whose dates don't cover today) are skipped.

Every flyer goes to R2 (image_store.store_flyer_file) as
flyers/<chain>/<hash>.pdf plus a page-1 cover, flyers/<chain>/<hash>-cover.webp;
the site shows the PDF in its own viewer. A chain's PDF is copied as is.
Flipbooks whose page images are public become a PDF of those pages (KAM's
issuu pages image.isu.pub/<doc>/jpg/page_N.jpg, walked until one is
missing; Zito's Real3D page list). Ramstore's promotions are posts on
/akcii/: the catalog's post carries its PDF (dflip), the others are images
that become a PDF. A flyer seen again only moves last_seen (and gets its
R2 copy if it had none). Every finder was checked live on 2026-12-17; a
site change makes that chain's finder return nothing (reported, the others
go on).

A flyer that is no longer valid loses its files (user rule): once its
valid_to has passed, or its chain's fetch succeeded today without it (the
chain replaced it), its PDF and cover are deleted from R2 and the row's
URLs cleared; the row stays as a record of what ran when. Files from before
R2 (/uploads/flyers/ on the NAS disk) are deleted the same way, and the
folder is emptied once no row points into it.

    uv run fetch_flyers.py [chain ...]      # default: FINDERS' chains
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import html
import io
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import unquote, urljoin

import httpx
import pypdfium2 as pdfium
from PIL import Image

import db
import image_store

UPLOADS = Path(__file__).resolve().parents[2] / 'data' / 'uploads'

MAX_PDF_BYTES = 80 * 1024 * 1024
MAX_PAGE_BYTES = 15 * 1024 * 1024
MAX_PAGES = 120
PAGE_MAX_SIDE = 2200  # a flipbook page in the PDF we build: readable zoomed in, ~0.5 MB
COVER_WIDTH = 720
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'}


@dataclass
class Found:
    viewer_url: str
    title: str | None = None
    pdf_url: str | None = None
    cover_url: str | None = None
    valid_from: dt.date | None = None
    valid_to: dt.date | None = None
    # a flipbook's page images, in order, or a pattern with {n} walked from 1
    page_urls: list[str] = field(default_factory=list)
    page_pattern: str | None = None


DATE_RANGE_RE = re.compile(r'(\d{1,2})(?:\.(\d{1,2}))?\.?\s*[-–]\s*(\d{1,2})\.(\d{1,2})\.(\d{4})')
FULL_DATE_RANGE_RE = re.compile(r'(\d{1,2})\.(\d{1,2})\.(\d{4})\.?\s*[-–]\s*(\d{1,2})\.(\d{1,2})\.(\d{4})')


def date_range(text: str | None) -> tuple[dt.date | None, dt.date | None]:
    """'16 - 22.11.2026', '19.11-22.11.2026' or '14.12.2026 – 20.12.2026'
    -> (from, to)."""
    full = FULL_DATE_RANGE_RE.search(text or '')
    if full:
        d1, m1, y1, d2, m2, y2 = map(int, full.groups())
        try:
            return dt.date(y1, m1, d1), dt.date(y2, m2, d2)
        except ValueError:
            return None, None
    m = DATE_RANGE_RE.search(text or '')
    if not m:
        return None, None
    d1, m1, d2, m2, y = m.groups()
    try:
        end = dt.date(int(y), int(m2), int(d2))
        start = dt.date(int(y), int(m1 or m2), int(d1))
    except ValueError:
        return None, None
    if start > end:  # a range across New Year
        start = start.replace(year=start.year - 1)
    return start, end


def _get(http: httpx.Client, url: str) -> str:
    r = http.get(url)
    r.raise_for_status()
    return r.text


def find_vero(http: httpx.Client) -> list[Found]:
    page = 'https://vero.com.mk/letoci/'
    t = _get(http, page)
    out = []
    for src in re.findall(r'source="(https://[^"]+\.pdf)"', t):
        name = unquote(src.rsplit('/', 1)[-1])
        m = re.search(r'letok\s*(\d+)-(\d{4})', name, re.I)
        out.append(Found(page, f'Леток {m.group(1)}/{m.group(2)}' if m else 'Леток', pdf_url=src))
    return list({f.pdf_url: f for f in out}.values())


def find_stokomak(http: httpx.Client) -> list[Found]:
    page = 'https://stokomak.com.mk/letok/'
    t = html.unescape(_get(http, page))
    urls = list(dict.fromkeys(u.replace('\\/', '/') for u in re.findall(r'"pdfUrl":"(https:[^"]+\.pdf)"', t)))
    # the page keeps last week's PDF up beside the current one, first; the
    # PDFs are images with no dates in them, so only the first is current
    return [Found(page, 'Леток', pdf_url=urls[0])] if urls else []


def find_spar(http: httpx.Client) -> list[Found]:
    page = 'https://spar.mk/catalog'
    t = _get(http, page).replace('\\"', '"')
    flyers = []
    for m in re.finditer(r'\{"id":\d+,"name":"[^"]*".*?"track_opens":\d+\}', t):
        try:
            flyers.append(json.loads(m.group(0)))
        except json.JSONDecodeError:
            continue
    flyers = [f for f in flyers if f.get('active') and f.get('pdf_url')]
    # the featured (national) one first, then the town catalogs by name
    flyers.sort(key=lambda f: (f.get('status') != 'featured', f.get('name') or ''))
    # the same catalog can be listed twice (featured and not, different files)
    seen: set[str] = set()
    flyers = [f for f in flyers
              if (k := (f.get('name') or '').strip().upper()) not in seen and not seen.add(k)]
    out = []
    for f in flyers:
        start = (f.get('starts_at') or '')[:10]
        end = (f.get('ends_at') or '')[:10]
        out.append(Found(page, f.get('name'), pdf_url=f['pdf_url'], cover_url=f.get('cover_url'),
                         valid_from=dt.date.fromisoformat(start) if start else None,
                         valid_to=dt.date.fromisoformat(end) if end else None))
    return out


def find_kam(http: httpx.Client) -> list[Found]:
    t = html.unescape(_get(http, 'https://kam.com.mk/letok.nspx'))
    m = re.search(r'e\.issuu\.com/embed\.html\?[^"]*?\bd=([^&"]+)[^"]*?\bu=([^&"]+)', t)
    if not m:
        return []
    doc = re.sub(r'_[0-9a-f]{12,}$', '', m.group(1))
    viewer = f'https://issuu.com/{m.group(2)}/docs/{doc}'
    p = _get(http, viewer)
    cover = re.search(r'property="og:image" content="([^"]+)"', p)
    title = re.search(r'property="og:title" content="([^"]+)"', p)
    name = html.unescape(title.group(1)) if title else doc
    start, end = date_range(name)
    shown = f'Леток {start:%d.%m}–{end:%d.%m.%Y}' if start and end else 'Леток'
    doc_id = re.search(r'image\.isu\.pub/([\w-]+)/jpg/page_1', p)
    pattern = f'https://image.isu.pub/{doc_id.group(1)}/jpg/page_{{n}}.jpg' if doc_id else None
    return [Found(viewer, shown, cover_url=cover.group(1) if cover else None, valid_from=start, valid_to=end,
                  page_pattern=pattern)]


def find_ramstore(http: httpx.Client) -> list[Found]:
    """Every promotion /akcii/ lists (its "Повеќе" cards, in the page's
    order). A post with a dflip book carries the PDF itself ("Рамсторама",
    also mirrored on fliphtml5, which we don't use); a post of images
    ("Аларм акции", "Каса акција", "Свеж свет") becomes a PDF of them. Dates
    come from the title ("АЛАРМ АКЦИЈА 14.12.2026 – 20.12.2026")."""
    t = _get(http, 'https://ramstore.com.mk/akcii/')
    posts = list(dict.fromkeys(re.findall(
        r'<figure>\s*<a href="(https://ramstore\.com\.mk/[^"#?]+/)"', t)))
    out = []
    for post in posts:
        p = _get(http, post)
        title_m = re.search(r'<h1 class="entry-title">(.*?)</h1>', p, re.S)
        title = html.unescape(re.sub(r'<[^>]+>', '', title_m.group(1))).strip() if title_m else None
        content = re.search(r'<div class="entry-content">(.*?)</article>', p, re.S)
        body = content.group(1) if content else ''
        start, end = date_range(title)
        shown = re.sub(r'\s*[-–]?\s*\d{1,2}\.\d{1,2}\.\d{4}\.?\s*[-–]\s*\d{1,2}\.\d{1,2}\.\d{4}\.?', '', title or '').strip()
        pdf = re.search(r'"source":"(https:[^"]+?\.pdf)"', body)
        if pdf:
            out.append(Found(post, shown or title, pdf_url=pdf.group(1).replace('\\/', '/'),
                             valid_from=start, valid_to=end))
            continue
        pages = [u for u in re.findall(r'<img[^>]+src="(https://ramstore\.com\.mk/wp-content/uploads/[^"]+)"', body)]
        # WordPress names resized copies "-300x180.jpg": the page shows the original
        pages = list(dict.fromkeys(re.sub(r'-\d+x\d+(\.\w+)$', r'\1', u) for u in pages))
        if pages:
            out.append(Found(post, shown or title, cover_url=pages[0], page_urls=pages,
                             valid_from=start, valid_to=end))
    return out


def find_zito(http: httpx.Client) -> list[Found]:
    home = _get(http, 'https://zito.com.mk/')
    links = [html.unescape(u) for u in re.findall(r'href="(https://zito\.com\.mk/\?r3d=[^"]+)"', home)]
    # the homepage's flyer banner first; other offers ("клуб-понуда-16-03-31-03")
    # only while their dd-mm-dd-mm dates cover today (old links stay up for months)
    links = sorted(dict.fromkeys(links), key=lambda u: 'флаер' not in unquote(u).lower())
    out = []
    for link in links:
        name = unquote(link.split('r3d=', 1)[-1])
        dates = re.search(r'(\d{1,2})-(\d{1,2})-(\d{1,2})-(\d{1,2})$', name)
        if dates and not _covers_today(*map(int, dates.groups())):
            continue
        t = html.unescape(_get(http, link))
        pages = [u.replace('\\/', '/') for u in re.findall(r'"src":"(https:[^"]+?\.(?:png|jpe?g|webp))"', t)]
        if pages:
            title = 'Флаер понуда' if 'флаер' in name.lower() else name.replace('-', ' ').capitalize()
            out.append(Found(link, title, cover_url=pages[0], page_urls=list(dict.fromkeys(pages))))
    return out


def _covers_today(d1: int, m1: int, d2: int, m2: int) -> bool:
    """A dd-mm..dd-mm range with no year: true if it covers today this year
    (a December-January range wraps)."""
    today = dt.date.today()
    try:
        start = dt.date(today.year - (1 if m1 > m2 and today.month <= m2 else 0), m1, d1)
        end = dt.date(start.year + (1 if m1 > m2 else 0), m2, d2)
    except ValueError:
        return True
    return start <= today <= end


FINDERS = {
    'vero': find_vero, 'kam': find_kam, 'ramstore': find_ramstore,
    'stokomak': find_stokomak, 'zito': find_zito, 'spar': find_spar,
}


def _cover_webp(img: Image.Image) -> bytes:
    img = img.convert('RGB')
    if img.width > COVER_WIDTH:
        img = img.resize((COVER_WIDTH, round(img.height * COVER_WIDTH / img.width)), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, 'WEBP', quality=82)
    return buf.getvalue()


def _download(http: httpx.Client, url: str, limit: int) -> bytes:
    with http.stream('GET', url) as r:
        r.raise_for_status()
        buf = bytearray()
        for chunk in r.iter_bytes():
            buf += chunk
            if len(buf) > limit:
                raise ValueError(f'{url}: over {limit // 1024 // 1024} MB')
    return bytes(buf)


def pdf_cover(pdf: bytes) -> bytes:
    """Page 1 of a PDF as the cover (pypdfium2, which pdfplumber already
    brings: the NAS image has no poppler, so pdftoppm failed there)."""
    doc = pdfium.PdfDocument(pdf)
    try:
        page = doc[0]
        img = page.render(scale=COVER_WIDTH / page.get_width()).to_pil()
        return _cover_webp(img)
    finally:
        doc.close()


def _page_images(http: httpx.Client, f: Found) -> list[bytes]:
    """A flipbook's pages: the listed URLs, or the pattern walked from page 1
    until a page is missing (issuu answers 403 past the end)."""
    if f.page_urls:
        return [_download(http, u, MAX_PAGE_BYTES) for u in f.page_urls[:MAX_PAGES]]
    pages: list[bytes] = []
    for n in range(1, MAX_PAGES + 1):
        try:
            pages.append(_download(http, f.page_pattern.format(n=n), MAX_PAGE_BYTES))
        except httpx.HTTPStatusError as e:
            if n > 1 and e.response.status_code in (403, 404):
                break
            raise
    return pages


def pages_to_pdf(pages: list[bytes]) -> bytes:
    """One PDF page per image (JPEG inside, longest side PAGE_MAX_SIDE)."""
    images = []
    for body in pages:
        with Image.open(io.BytesIO(body)) as im:
            im = im.convert('RGB')
            im.thumbnail((PAGE_MAX_SIDE, PAGE_MAX_SIDE), Image.LANCZOS)
            images.append(im)
    if not images:
        raise ValueError('the flipbook has no pages')
    buf = io.BytesIO()
    images[0].save(buf, 'PDF', save_all=True, append_images=images[1:], resolution=150, quality=80)
    return buf.getvalue()


# image codecs browsers decode slowly in pdf.js's wasm (Ramstore's catalog: 60
# JPEG 2000 pages froze the viewer), so such a PDF is redrawn as JPEG pages
HEAVY_PDF_FILTERS = (b'/JPXDecode', b'/JBIG2Decode')
LIGHT_PAGE_DPI_SCALE = 2.0  # pdfium scale (72 dpi x 2); capped by PAGE_MAX_SIDE


def light_pdf(pdf: bytes) -> bytes:
    """The PDF as is, or redrawn as one JPEG per page (pages_to_pdf) when it
    holds JPEG 2000 or JBIG2 images. Its text and vectors become pixels,
    which a flyer page already mostly is."""
    if not any(f in pdf for f in HEAVY_PDF_FILTERS):
        return pdf
    doc = pdfium.PdfDocument(pdf)
    try:
        pages = []
        for i in range(min(len(doc), MAX_PAGES)):
            page = doc[i]
            scale = min(LIGHT_PAGE_DPI_SCALE, PAGE_MAX_SIDE / max(page.get_width(), page.get_height()))
            img = page.render(scale=scale).to_pil().convert('RGB')
            buf = io.BytesIO()
            img.save(buf, 'JPEG', quality=85)
            pages.append(buf.getvalue())
    finally:
        doc.close()
    return pages_to_pdf(pages)


def _on_r2(url: str | None) -> bool:
    base = image_store.public_base()
    return bool(url and base and url.startswith(f'{base}/flyers/'))


def store(http: httpx.Client, cur, chain_id: str, slug: str, f: Found, today: dt.date,
          position: int) -> tuple[str, str]:
    """Archives one flyer on R2 and upserts its row. The row's key is the
    hash of the chain's PDF, or for a flipbook of its cover (as before R2, so
    rows stay the same flyer); a flyer already on R2 isn't sent again."""
    pdf: bytes | None = None
    cover: bytes | None = None
    if f.pdf_url:
        pdf = _download(http, f.pdf_url, MAX_PDF_BYTES)
        if not pdf.startswith(b'%PDF'):
            raise ValueError(f'{f.pdf_url}: not a PDF')
        digest = hashlib.sha256(pdf).hexdigest()
    elif f.cover_url:
        cover_src = _download(http, f.cover_url, 30 * 1024 * 1024)
        digest = hashlib.sha256(cover_src).hexdigest()
        with Image.open(io.BytesIO(cover_src)) as img:
            cover = _cover_webp(img)
    else:
        raise ValueError('neither a PDF nor a cover')

    cur.execute('select pdf_url, cover_url from chain_flyers where chain_id = %s and content_hash = %s',
                (chain_id, digest))
    row = cur.fetchone()
    have_pdf, have_cover = (row or (None, None))
    flipbook = bool(f.page_urls or f.page_pattern)
    key = f'flyers/{slug}/{digest[:16]}'

    pdf_url = have_pdf if _on_r2(have_pdf) else None
    if pdf_url is None and pdf is None and flipbook:
        pdf = pages_to_pdf(_page_images(http, f))
    if pdf_url is None and pdf is not None:
        pdf = light_pdf(pdf)
        # named by what's uploaded (a redrawn PDF differs from the chain's), so
        # a changed file never hides behind the old name's year-long cache
        pdf_key = f'flyers/{slug}/{hashlib.sha256(pdf).hexdigest()[:16]}'
        pdf_url = image_store.store_flyer_file(f'{pdf_key}.pdf', pdf, 'application/pdf')

    cover_url = have_cover if _on_r2(have_cover) else None
    if cover_url is None:
        if cover is None and f.cover_url:
            with Image.open(io.BytesIO(_download(http, f.cover_url, 20 * 1024 * 1024))) as img:
                cover = _cover_webp(img)
        if cover is None:
            cover = pdf_cover(pdf)
        cover_url = image_store.store_flyer_file(f'{key}-cover.webp', cover, 'image/webp')

    cur.execute(
        """insert into chain_flyers (chain_id, title, viewer_url, source_url, pdf_url, cover_url,
               content_hash, valid_from, valid_to, first_seen, last_seen, position)
           values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
           on conflict (chain_id, content_hash) do update set last_seen = excluded.last_seen,
             position = excluded.position,
             title = excluded.title, viewer_url = excluded.viewer_url,
             pdf_url = coalesce(excluded.pdf_url, chain_flyers.pdf_url),
             cover_url = coalesce(excluded.cover_url, chain_flyers.cover_url),
             valid_from = coalesce(excluded.valid_from, chain_flyers.valid_from),
             valid_to = coalesce(excluded.valid_to, chain_flyers.valid_to)
           returning (xmax = 0), id::text""",
        (chain_id, f.title, f.viewer_url, f.pdf_url or f.cover_url, pdf_url, cover_url, digest,
         f.valid_from, f.valid_to, today, today, position))
    is_new, flyer_id = cur.fetchone()
    return ('new' if is_new else 'seen'), flyer_id


def _delete_file(url: str) -> None:
    if url.startswith('/uploads/flyers/'):
        (UPLOADS / url.removeprefix('/uploads/')).unlink(missing_ok=True)
    elif _on_r2(url):
        image_store.delete_flyer_file(url)


def retire(cur, today: dt.date, chain_ids: list[str], kept_ids: list[str]) -> int:
    """Deletes the files of flyers no longer valid: expired at any chain, or
    missing from this run's fetch of a chain that succeeded (chain_ids;
    kept_ids are the flyers it found), and clears their URLs. Returns how
    many flyers it cleared."""
    cur.execute(
        """select id, pdf_url, cover_url from chain_flyers
           where (pdf_url is not null or cover_url is not null)
             and (valid_to < %s or (chain_id = any(%s::uuid[]) and id <> all(%s::uuid[])))""",
        (today, chain_ids, kept_ids))
    rows = cur.fetchall()
    for flyer_id, pdf_url, cover_url in rows:
        for url in (pdf_url, cover_url):
            if url:
                _delete_file(url)
        cur.execute('update chain_flyers set pdf_url = null, cover_url = null where id = %s', (flyer_id,))
    return len(rows)


def sweep_disk(cur) -> int:
    """Pre-R2 flyer files on this machine's disk: once no row points at
    /uploads/flyers/ any more, every file left there is deleted."""
    folder = UPLOADS / 'flyers'
    cur.execute("select count(*) from chain_flyers where pdf_url like '/uploads/flyers/%%' or cover_url like '/uploads/flyers/%%'")
    if cur.fetchone()[0] or not folder.is_dir():
        return 0
    files = [f for f in folder.rglob('*') if f.is_file()]
    for f in files:
        f.unlink()
    for d in sorted((d for d in folder.rglob('*') if d.is_dir()), key=lambda d: len(d.parts), reverse=True):
        d.rmdir()
    return len(files)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('chains', nargs='*')
    args = ap.parse_args()
    slugs = args.chains or list(FINDERS)
    today = dt.date.today()
    failed = []
    fetched: list[str] = []
    kept: list[str] = []
    with db.connect() as conn, conn.cursor() as cur, \
            httpx.Client(headers=UA, timeout=60, follow_redirects=True) as http:
        cur.execute('select slug, id::text from chains where slug = any(%s)', (slugs,))
        ids = dict(cur.fetchall())
        for slug in slugs:
            if slug not in FINDERS or slug not in ids:
                print(f'{slug}: no finder or chain', flush=True)
                failed.append(slug)
                continue
            try:
                found = FINDERS[slug](http)
                if not found:
                    raise ValueError('no flyer found on the page (site changed?)')
                found = [f for f in found if not f.valid_to or f.valid_to >= today]
                if not found:
                    raise ValueError('every flyer on the page has expired')
                for position, f in enumerate(found):
                    state, flyer_id = store(http, cur, ids[slug], slug, f, today, position)
                    kept.append(flyer_id)
                    print(f'{slug}: {state} {f.title!r} {f.valid_from or ""}..{f.valid_to or ""}', flush=True)
                conn.commit()
                fetched.append(ids[slug])
            except (httpx.HTTPError, ValueError, OSError, pdfium.PdfiumError) as e:
                conn.rollback()
                failed.append(slug)
                print(f'{slug}: FAILED {e}', flush=True)
        # after the fetches, so a flyer re-listed today is never deleted
        cleared = retire(cur, today, fetched, kept)
        conn.commit()
        swept = sweep_disk(cur)
        print(f'retired {cleared} flyer(s) no longer valid; {swept} old file(s) removed from disk', flush=True)
    if failed:
        print(f'failed: {", ".join(failed)}')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
