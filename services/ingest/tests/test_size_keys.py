"""Loose goods: an unbranded listing with no size counts as 1 kg only beside
a real 1 kg listing (build_gold_products._size_keys). No database."""

from build_gold_products import _KG_KEY, SilverItem, _size_keys, compatible_groups


def _item(chain, raw, brand=None, size=None, unit_type=None, unit=None):
    return SilverItem(id=raw, chain_id=chain, raw_string=raw, category_id="c", unit_type=unit_type, size_value=size,
                      size_unit=unit, package_size=1 if size else None, brand_id=brand, brand_raw=None, sale_type="")


def test_loose_listing_meets_one_kg():
    kam = _item("kam", "ЈАБОЛКО ГАЛА")
    ram = _item("ramstore", "ЈАБОЛКА ГАЛА 1КГ (Р)", size=1000.0, unit_type="weight", unit="g")
    assert _size_keys([kam, ram]) == [_KG_KEY, _KG_KEY]


def test_loose_listing_meets_branded_sizeless_without_a_kg_listing():
    # 2026-10-10: counting every unbranded no-size listing as 1 kg split
    # "СВЕЌА РОДЕНДЕНСКА САМУРАЈ ПАРТИ 0" from Ramstore's unbranded candle
    vero = _item("vero", "СВЕЌА РОДЕНДЕНСКА САМУРАЈ ПАРТИ 0", brand="samurai")
    ram = _item("ramstore", "ПАРТИ РОДЕНДЕНСКА СВЕЌИЧКА БРОЈ 0")
    assert len(set(_size_keys([vero, ram]))) == 1
    assert len(compatible_groups([vero, ram])) == 1
