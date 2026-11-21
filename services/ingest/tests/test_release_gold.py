"""release_gold: what flags a silver row and what holds a gold product back."""

from decimal import Decimal

import pytest

from release_gold import gold_blockers, silver_blockers

FAM = {"b1": "m1", "b2": "m1", "b3": "b3"}
NAMES = {"b1": ("ТАФТ", "Taft"), "b2": ("ШВАРЦКОПФ",), "b3": ("ДРУГ",)}
DEPT = {"c1": "d1", "c1b": "d1", "c2": "d2"}


def gold(**kw):
    g = {"name": "ТАФТ Гел 150мл", "name_en": "Taft Gel 150ml", "category_id": "c1", "brand_id": "b1",
         "size_value": Decimal("150"), "size_unit": "ml", "package_size": 1, "sale_type": "undetermined"}
    return g | kw


def member(**kw):
    m = {"raw": "ТАФТ ГЕЛ ЗА КОСА 150МЛ", "category_id": "c1", "brand_id": "b1",
         "size_value": Decimal("150"), "size_unit": "ml", "package_size": 1, "check_status": "checked"}
    return m | kw


@pytest.mark.parametrize("m, g, want", [
    (member(), gold(), []),
    # same family (one maker) is fine; another family isn't
    (member(brand_id="b2", raw="ШВАРЦКОПФ ТАФТ ГЕЛ 150МЛ"), gold(), []),
    (member(brand_id="b3", raw="ДРУГ ГЕЛ 150МЛ"), gold(), ["brand_differs"]),
    (member(raw="ГЕЛ ЗА КОСА 150МЛ"), gold(), ["brand_not_in_raw"]),
    # an unbranded row must still name the gold brand
    (member(brand_id=None, raw="ГЕЛ ЗА КОСА 150МЛ"), gold(), ["brand_not_in_raw"]),
    (member(category_id="c1b"), gold(), []),  # sibling subcategory
    (member(category_id="c2"), gold(), ["category_differs"]),
    (member(raw="ТАФТ ГЕЛ 50МЛ", size_value=Decimal("50")), gold(), ["size_differs"]),
    # a hand-fixed size that disagrees with the raw text
    (member(raw="ТАФТ ГЕЛ 759МЛ", size_value=Decimal("750")), gold(size_value=Decimal("750")), ["size_not_raw"]),
    # "10/1 165 Г" parses as 10x165; a 10x16.5 row is still its raw text
    (member(raw="ТАФТ КЕСА 10/1 165 Г.", size_value=Decimal("16.5"), size_unit="g", package_size=10),
     gold(size_value=Decimal("16.5"), size_unit="g", package_size=10), []),
])
def test_silver_blockers(m, g, want):
    assert silver_blockers(m, g, FAM, NAMES, DEPT) == want


@pytest.mark.parametrize("g, ms, image, want", [
    (gold(), [member()], True, []),
    (gold(), [member(check_status="legacy")], True, []),
    (gold(), [member()], False, ["no_image"]),
    (gold(name_en=None), [member()], True, ["no_name_en"]),
    (gold(category_id="c2"), [member()], True, ["category_not_in_members"]),
    (gold(brand_id=None), [member()], True, ["brands_disagree"]),
    (gold(size_value=None, size_unit=None), [member(size_value=None, size_unit=None)], True, ["no_size"]),
    (gold(size_value=None, size_unit=None, sale_type="raw_bulk"), [member(size_value=None, size_unit=None)], True, []),
    (gold(), [member(), member(check_status="flagged")], True, ["members_not_checked"]),
    (gold(), [member(check_status="pending")], True, ["members_not_checked"]),
])
def test_gold_blockers(g, ms, image, want):
    assert gold_blockers(g, ms, image) == want
