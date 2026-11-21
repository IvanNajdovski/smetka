"""dm.mk's price column re-read: the table's blue lines must not reach OCR.

With a grey threshold they stayed in, and the digits-only read found 1 price
on a 50-row page, so the dm Bio 1.5% milk (99 ден., page OCR "59") was
dropped as unprinted (2026-11-15)."""

from PIL import Image, ImageDraw

from parsers.dm_mk import _dark_text


def test_blue_lines_go_black_text_stays():
    img = Image.new("RGB", (60, 20), "white")
    d = ImageDraw.Draw(img)
    d.line((0, 10, 59, 10), fill=(5, 103, 174))    # the line blue sampled from a real page
    d.rectangle((5, 3, 8, 16), fill=(20, 20, 20))  # a glyph stroke
    out = _dark_text(img)
    assert out.mode == "L"
    assert out.getpixel((30, 10)) == 255  # line gone
    assert out.getpixel((6, 10)) == 0     # text kept where the line crosses it
    assert out.getpixel((30, 3)) == 255   # background white
