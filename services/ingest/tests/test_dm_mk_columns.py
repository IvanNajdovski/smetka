"""dm.mk's column starts must run left to right.

A header label OCR'd out of place put a column left of the one before it,
the price column's crop ran right to left, and the whole dm parse failed
with "Coordinate 'right' is less than 'left'" (2026-12-03)."""

import pytest
from PIL import Image

from parsers.dm_mk import _COLUMN_ORDER, _DEFAULT_STARTS, _resolve_column_starts, column_prices


def _ordered(starts: dict[str, int]) -> bool:
    xs = [starts[c] for c in _COLUMN_ORDER]
    return all(a < b for a, b in zip(xs, xs[1:]))


@pytest.mark.parametrize("found", [
    {},                                                    # no header read at all
    {"price": 780, "unit_avail": 895, "regular_price": 1535, "discount_price": 1619,
     "discount_type": 1775, "discount_period": 1945},      # every label read
    {"unit_avail": 700},                                   # only the unit price, left of the price default
    {"price": 1400, "unit_avail": 895},                    # price label read far right
    {"price": 780, "unit_avail": 895, "discount_price": 120},  # a stray "Цена" in the banner
    {"price": 2000},                                       # price alone near the right edge
    {"discount_period": 300},                              # last column alone, far left
])
def test_starts_run_left_to_right(found):
    assert _ordered(_resolve_column_starts(found))


def test_good_header_is_kept_as_read():
    found = {"price": 790, "unit_avail": 900, "regular_price": 1540}
    starts = _resolve_column_starts(found)
    assert {c: starts[c] for c in found} == found


def test_columns_past_the_last_label_keep_their_spacing():
    starts = _resolve_column_starts({"price": 800})
    assert starts["unit_avail"] == 800 + _DEFAULT_STARTS["unit_avail"] - _DEFAULT_STARTS["price"]


def test_price_column_with_no_width_reads_nothing():
    img = Image.new("RGB", (100, 100), "white")
    assert column_prices(img, 60, 40, 10) == []
    assert column_prices(img, 10, 40, 200) == []
