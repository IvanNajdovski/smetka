"""sold_by_weight: which 1 kg products are priced per kg, and which are packs or pieces."""

import pytest

from sold_by_weight import is_sold_by_weight, member_kind, sync

PRODUCE = "Овошје и зеленчук"
DAIRY = "Млечни производи"


@pytest.mark.parametrize("raw, want", [
    ("DOMATI REFUS", "loose"),
    ("КАШКАВАЛ КРАВЈО РЕФУС 1КГ", "loose"),
    ("ДОМАТ ЦРВЕН КГ", "loose"),
    ("ЈАБОЛКА ГАЛА 1КГ (Р)", "loose"),
    ("ДИЊА РУСКИ АНАНАС 1КГ (P)", "loose"),
    ("ЕДАМ 250-300 ГР.", "loose"),  # one piece's weight, sold by the kg
    ("БРАШНО Т-400 1КГ", "kilo"),
    ("ШЕЌЕР 1 КГ", "kilo"),  # a number and a space is no bare "КГ"
    ("ОРИЗ 1000Г", "kilo"),
    ("МАРУЛА ЗЕЛЕНА ПАРЧЕ (Р)", "piece"),  # "(Р)" is on goods sold by the piece too
    ("КРОМИД МРЕЖА 1КГ", "packed"),
    ("ГРОЗЈЕ", "none"),
    ("СИРЕЊЕ 500Г", "other"),
    ("КОМПИР 11КГ", "other"),
])
def test_member_kind(raw, want):
    assert member_kind(raw) == want


@pytest.mark.parametrize("department, sale_type, members, prices, want", [
    (DAIRY, "undetermined", [("a", "СИРЕЊЕ КРАВЈО РЕФУС")], {"a": 420}, True),
    # the same bag of flour in two chains: 1 kg, but a pack
    ("Зачини и додатоци", "packaged", [("a", "БРАШНО 1КГ"), ("b", "БРАШНО Т-400 1 КГ")], {}, False),
    (PRODUCE, "raw_bulk", [("a", "ЈАБОЛКА 1КГ")], {}, True),
    (PRODUCE, "undetermined", [("a", "ЈАБОЛКА 1КГ")], {}, False),
    # no unit at any chain: may be per piece
    (PRODUCE, "raw_bulk", [("a", "LIME")], {"a": 25}, False),
    (PRODUCE, "raw_bulk", [("a", "ЛИМЕТА КГ"), ("b", "LIME")], {"a": 250, "b": 230}, True),
    (PRODUCE, "raw_bulk", [("a", "ЛИМЕТА КГ"), ("b", "LIME")], {"a": 250, "b": 25}, False),
    (PRODUCE, "raw_bulk", [("a", "МАРУЛА КГ"), ("b", "МАРУЛА ПАРЧЕ (Р)")], {}, False),
    (PRODUCE, "raw_bulk", [("a", "КРОМИД КГ"), ("b", "КРОМИД МРЕЖА 1КГ")], {}, False),
    ("Домаќинство и чистење", "undetermined", [("a", "ДЕТЕРГЕНТ КГ")], {}, False),
])
def test_is_sold_by_weight(department, sale_type, members, prices, want):
    assert is_sold_by_weight(department, sale_type, members, prices) is want


def test_sync_marks_and_unmarks(conn, seed):
    chain = seed.chain("vero")
    dairy = seed.category(DAIRY)
    cheese = seed.category("Сирење", parent_id=dairy)
    size = dict(size_value=1000, size_unit="g", category_id=cheese)
    loose = seed.gold("Сирење", members=[seed.silver(chain, "СИРЕЊЕ РЕФУС", **size)], **size)
    pack = seed.gold("Сирење 1кг", members=[seed.silver(chain, "СИРЕЊЕ 1КГ", **size)], sold_by_weight=True, **size)
    assert sync(conn) == (1, 1)
    flags = dict(conn.execute("select id::text, sold_by_weight from gold_products").fetchall())
    assert flags == {loose: True, pack: False}
    assert sync(conn) == (0, 0)


def test_list_lines_keep_fractions_and_the_flag(conn, seed):
    """resolve_list_items (0115) runs on every list write: it used to cast qty to int."""
    loose = seed.gold("Сирење", sold_by_weight=True)
    pack = seed.gold("Млеко")
    out = conn.execute(
        "select resolve_list_items(%s::jsonb)",
        (f'[{{"id":"{loose}","qty":0.3,"checked":false,"addedAt":1}},'
         f'{{"id":"{pack}","qty":2,"checked":false,"addedAt":2,"byWeight":true}}]',)).fetchone()[0]
    assert [(line["qty"], line.get("byWeight")) for line in out] == [(0.3, True), (2, None)]
