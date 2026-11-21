import pytest

from apply_review_decisions import check, same


@pytest.mark.parametrize("a,b,expected", [
    (800, 800.0, True),
    ("800.000", 800, True),
    (None, "", True),
    ("", None, True),
    (None, 0, False),
    ("ИМАКО Пино Гриџо ", "ИМАКО Пино Гриџо", True),
    ("Pinot Grigio", "Pinot Noir", False),
])
def test_same(a, b, expected):
    assert same(a, b) is expected


@pytest.mark.parametrize("decision,ok", [
    ({"kind": "gold", "id": "x", "action": "confirm"}, True),
    ({"kind": "brand", "id": "x", "action": "confirm"}, False),
    ({"kind": "gold", "id": "x", "action": "change", "field": "status", "old": "a", "new": "b"}, False),
    ({"kind": "gold", "id": "x", "action": "change", "field": "canonical_name_en", "new": "b"}, False),
    ({"kind": "silver", "id": "x", "action": "change", "field": "size_value", "old": 800, "new": 1000}, True),
    ({"kind": "silver", "id": "x", "action": "remove_image", "url": "u"}, False),
    ({"kind": "gold", "id": "x", "action": "remove_barcode"}, False),
    ({"kind": "gold", "id": "x", "action": "propose_merge", "into": "y"}, True),
    ({"kind": "gold", "action": "confirm"}, False),
    ({"kind": "gold", "id": "x", "action": "drop_table"}, False),
])
def test_check(decision, ok):
    assert (check(decision) is None) is ok
