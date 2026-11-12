"""A bag's size is its piece count, so gold's size key adds its litres:
FINO's 20 l and 35 l packs of 30 were merged into one gold product
(2026-11-12) once both were stored as 30 pieces."""

from build_gold_products import SilverItem, _size_key
from normalize import bag_litres


def _bag(raw, n=30):
    return SilverItem(id=raw, chain_id="c", raw_string=raw, category_id="", unit_type="count", size_value=n,
                      size_unit="count", package_size=1, brand_id="fino", brand_raw="ФИНО", sale_type="unit")


def test_bag_litres():
    assert bag_litres("ВРЕЌИ ЗА ОТПАД ФИНО ВО БОЈА 20ЛИТ, 30/1") == 20.0
    assert bag_litres("KESE ZA \\UBRE FINO HD  35L 30/1 VO BOJA") == 35.0
    assert bag_litres("ЈОГУРТ 1Л") is None  # not a bag


def test_bags_of_different_litres_never_share_a_size_key():
    assert _size_key(_bag("ВРЕЌИ ЗА ОТПАД ФИНО ВО БОЈА 20ЛИТ, 30/1")) != _size_key(_bag("KESE ZA \\UBRE FINO HD  35L 30/1 VO BOJA"))
    assert _size_key(_bag("КЕСИ ЗА ОТПАД ФИНО 35л 30/1")) == _size_key(_bag("KESE ZA \\UBRE FINO HD  35L 30/1 VO BOJA"))
