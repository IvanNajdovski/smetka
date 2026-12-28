"""A needle's gauge isn't a size, so gold's size key adds it: a 20G and a 22G
box of 100 are both 100 pieces but not one product."""

from build_gold_products import SilverItem, _size_key
from normalize import needle_gauge


def _needles(raw, n=100):
    return SilverItem(id=raw, chain_id="c", raw_string=raw, category_id="", unit_type="count", size_value=n,
                      size_unit="count", package_size=1, brand_id=None, brand_raw=None, sale_type="unit")


def test_needle_gauge():
    assert needle_gauge("IGLA 22G (1 1/2'') x 0,70x40mm /100") == 22
    assert needle_gauge("IV KANILA 18 G (FARC)") == 18
    assert needle_gauge("BEPANTHEN BABY mast 30g") is None
    assert needle_gauge("IGLA (0,8 x 40mm) x 100 (HOS2)") is None


def test_different_gauges_never_share_a_size_key():
    a, b = _needles("I.V. KANILA 20G, (pen type) /100"), _needles("I.V. KANILA 22G, (pen type) /100")
    assert _size_key(a) != _size_key(b)
    assert _size_key(a) == _size_key(_needles("KANILA 20G /100"))
