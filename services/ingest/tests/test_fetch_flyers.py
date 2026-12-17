"""fetch_flyers: flipbook pages become a PDF and a PDF gets its cover with
no outside program (the NAS image has no poppler: pdftoppm made Vero's and
Stokomak's flyers fail every night from 2026-12-01 to 12-17)."""

import io

import pypdfium2 as pdfium
from PIL import Image

import fetch_flyers


def _page(colour: str, size=(800, 1130)) -> bytes:
    buf = io.BytesIO()
    Image.new('RGB', size, colour).save(buf, 'PNG')
    return buf.getvalue()


def test_pages_become_one_pdf_page_each_in_order():
    pdf = fetch_flyers.pages_to_pdf([_page('red'), _page('green'), _page('blue', (3000, 4240))])
    assert pdf.startswith(b'%PDF')
    doc = pdfium.PdfDocument(pdf)
    assert len(doc) == 3
    # the oversized page is shrunk, keeping its shape
    w, h = doc[2].get_size()
    assert abs(h / w - 4240 / 3000) < 0.01
    doc.close()


def test_pdf_cover_is_a_webp_of_page_one_at_cover_width():
    pdf = fetch_flyers.pages_to_pdf([_page('red'), _page('blue')])
    cover = fetch_flyers.pdf_cover(pdf)
    with Image.open(io.BytesIO(cover)) as img:
        assert img.format == 'WEBP'
        assert img.width == fetch_flyers.COVER_WIDTH
        r, g, b = img.convert('RGB').getpixel((10, 10))
        assert r > 200 and g < 60 and b < 60


def test_no_pages_is_an_error_not_an_empty_pdf():
    try:
        fetch_flyers.pages_to_pdf([])
    except ValueError:
        return
    raise AssertionError('expected ValueError')
