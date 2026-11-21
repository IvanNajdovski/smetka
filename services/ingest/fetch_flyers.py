"""Archive every current promotional flyer (леток / каталог) each chain lists
on its own website into chain_flyers, for the web home page. `position`
keeps the page's order (0 = the main one, e.g. Spar's national catalog
before its town catalogs); expired ones (valid_to before today, or a Zito
link whose dates don't cover today) are skipped.

PDFs are copied to data/uploads/flyers/<chain>/<hash>.pdf with a cover
rendered from page 1; flipbooks without a file (KAM on issuu, Ramstore on
fliphtml5, Zito's Real3D pages) get their cover image and a link to the
chain's own viewer. A flyer seen again only moves last_seen. Every finder
was checked live on 2026-11-20; a site change makes that chain's finder
return nothing (reported, the others go on).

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
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import unquote, urljoin

import httpx
from PIL import Image

import db

ROOT = Path(__file__).resolve().parents[2]
UPLOADS = ROOT / 'data' / 'uploads'
MAX_PDF_BYTES = 80 * 1024 * 1024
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


DATE_RANGE_RE = re.compile(r'(\d{1,2})(?:\.(\d{1,2}))?\.?\s*[-–]\s*(\d{1,2})\.(\d{1,2})\.(\d{4})')


def date_range(text: str | None) -> tuple[dt.date | None, dt.date | None]:
    """'16 - 22.11.2026' or '19.11-22.11.2026' -> (from, to)."""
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
    return [Found(viewer, shown, cover_url=cover.group(1) if cover else None, valid_from=start, valid_to=end)]


def find_ramstore(http: httpx.Client) -> list[Found]:
    t = _get(http, 'https://ramstore.com.mk/akcii/')
    m = re.search(r'https://online\.fliphtml5\.com/(\w+)/(\w+)/', t)
    if not m:
        return []
    viewer = m.group(0)
    return [Found(viewer, 'Каталог', cover_url=f'{viewer}files/shot.jpg')]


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
            out.append(Found(link, title, cover_url=pages[0]))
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


def _webp(img: Image.Image, dest: Path) -> None:
    img = img.convert('RGB')
    if img.width > COVER_WIDTH:
        img = img.resize((COVER_WIDTH, round(img.height * COVER_WIDTH / img.width)), Image.LANCZOS)
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, 'WEBP', quality=82)


def _download(http: httpx.Client, url: str, limit: int) -> bytes:
    with http.stream('GET', url) as r:
        r.raise_for_status()
        buf = bytearray()
        for chunk in r.iter_bytes():
            buf += chunk
            if len(buf) > limit:
                raise ValueError(f'{url}: over {limit // 1024 // 1024} MB')
    return bytes(buf)


def _pdf_cover(pdf: Path, dest: Path) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(['pdftoppm', '-f', '1', '-l', '1', '-r', '90', '-png', str(pdf), f'{tmp}/c'],
                       check=True, timeout=120, capture_output=True)
        page = next(Path(tmp).glob('c*.png'))
        with Image.open(page) as img:
            _webp(img, dest)


def store(http: httpx.Client, cur, chain_id: str, slug: str, f: Found, today: dt.date, position: int) -> str:
    folder = UPLOADS / 'flyers' / slug
    pdf_rel = cover_rel = None
    if f.pdf_url:
        data = _download(http, f.pdf_url, MAX_PDF_BYTES)
        if not data.startswith(b'%PDF'):
            raise ValueError(f'{f.pdf_url}: not a PDF')
        digest = hashlib.sha256(data).hexdigest()
        pdf_path = folder / f'{digest[:16]}.pdf'
        cover_path = folder / f'{digest[:16]}-cover.webp'
        if not pdf_path.exists():
            folder.mkdir(parents=True, exist_ok=True)
            pdf_path.write_bytes(data)
        if not cover_path.exists():
            if f.cover_url:
                with Image.open(io.BytesIO(_download(http, f.cover_url, 20 * 1024 * 1024))) as img:
                    _webp(img, cover_path)
            else:
                _pdf_cover(pdf_path, cover_path)
        pdf_rel = f'/uploads/flyers/{slug}/{pdf_path.name}'
    elif f.cover_url:
        data = _download(http, f.cover_url, 30 * 1024 * 1024)
        digest = hashlib.sha256(data).hexdigest()
        cover_path = folder / f'{digest[:16]}-cover.webp'
        if not cover_path.exists():
            with Image.open(io.BytesIO(data)) as img:
                _webp(img, cover_path)
    else:
        raise ValueError('neither a PDF nor a cover')
    cover_rel = f'/uploads/flyers/{slug}/{cover_path.name}'
    cur.execute(
        """insert into chain_flyers (chain_id, title, viewer_url, source_url, pdf_url, cover_url,
               content_hash, valid_from, valid_to, first_seen, last_seen, position)
           values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
           on conflict (chain_id, content_hash) do update set last_seen = excluded.last_seen,
             position = excluded.position,
             title = excluded.title, viewer_url = excluded.viewer_url,
             valid_from = coalesce(excluded.valid_from, chain_flyers.valid_from),
             valid_to = coalesce(excluded.valid_to, chain_flyers.valid_to)
           returning (xmax = 0)""",
        (chain_id, f.title, f.viewer_url, f.pdf_url or f.cover_url, pdf_rel, cover_rel, digest,
         f.valid_from, f.valid_to, today, today, position))
    return 'new' if cur.fetchone()[0] else 'seen'


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('chains', nargs='*')
    args = ap.parse_args()
    slugs = args.chains or list(FINDERS)
    today = dt.date.today()
    failed = []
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
                    state = store(http, cur, ids[slug], slug, f, today, position)
                    print(f'{slug}: {state} {f.title!r} {f.valid_from or ""}..{f.valid_to or ""}', flush=True)
                conn.commit()
            except (httpx.HTTPError, ValueError, OSError, subprocess.SubprocessError) as e:
                conn.rollback()
                failed.append(slug)
                print(f'{slug}: FAILED {e}', flush=True)
    if failed:
        print(f'failed: {", ".join(failed)}')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
