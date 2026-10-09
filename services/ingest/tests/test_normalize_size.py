import pytest

from normalize import parse_size


@pytest.mark.parametrize("raw, value, unit, unit_type", [
    ("МЛЕКО 250GR", 250.0, "g", "weight"),
    ("МЛЕКО 250ГР", 250.0, "g", "weight"),
    ("СОК 1.5L", 1500.0, "ml", "volume"),
    ("СОК 1,5Л", 1500.0, "ml", "volume"),
    ("ВОДА 500ML", 500.0, "ml", "volume"),
    ("ВОДА 500МЛ", 500.0, "ml", "volume"),
    ("БРАШНО 2КГ", 2000.0, "g", "weight"),
    ("КОКА КОЛА 1.750МЛ", 1750.0, "ml", "volume"),  # period = thousands on ml/g
    # a bare КГ: sold by the kg, same as Ramstore's "1КГ"
    ("ДОМАТ ЦРВЕН КГ", 1000.0, "g", "weight"),
    ("ГАУДА ПАЛАДИН 48% КГ", 1000.0, "g", "weight"),
    ("ПЕКАРСКИ КОМПИР КГ.,", 1000.0, "g", "weight"),
    ("BANANI KG", 1000.0, "g", "weight"),
    ("ГРАШОК КГ. -50%", 1000.0, "g", "weight"),
    ("ОКТОПОД 4+ КГ", 1000.0, "g", "weight"),
    ("DOMATI REFUS", 1000.0, "g", "weight"),  # Spar: рефус = loose, by weight
    ("ЈАБОЛКА ГАЛА 1КГ (Р)", 1000.0, "g", "weight"),
])
def test_plain_sizes(raw, value, unit, unit_type):
    size = parse_size(raw)
    assert (size.value, size.unit, size.unit_type) == (value, unit, unit_type)
    assert size.package_count is None


@pytest.mark.parametrize("raw, value, count", [
    ("6h0.33l", 330.0, 6),
    ("САПУН 3x100ГР", 100.0, 3),
])
def test_multipack(raw, value, count):
    size = parse_size(raw)
    assert (size.value, size.package_count) == (value, count)


@pytest.mark.parametrize("raw, count", [
    ("ПИВО 1,5Л 5+1 ГРАТИС", 6),
    ("ПИВО 5+1 ГРАТИС 1,5Л", 6),
    ("ЛИМОНАДА 4+2 0.5Л", 6),
    ("ЧИПС 18Г 8/1", 8),
])
def test_promo_and_n_of_one_packs(raw, count):
    size = parse_size(raw)
    assert size.package_count == count


def test_count_size_is_not_a_multipack():
    size = parse_size("ВЛАЖНИ 72/1")
    assert (size.value, size.unit, size.unit_type) == (72.0, "count", "count")
    assert size.package_count is None


def test_no_size():
    assert parse_size("ХЛЕБ БЕЛ") is None
    assert parse_size("ПЕЛЕНИ 4+2") is None  # pack words without a size: nothing to multiply


@pytest.mark.parametrize("raw", [
    "ЛУБЕНИЦА",               # no unit: may be sold by the piece, stays unknown
    "МАГДОНОС ВРСКА",
    "КГМ ПЛОЧКИ",             # КГ inside a word
    "PAPUЧI DETSKI KG-6 09/24",          # a code, not a unit
    "ДЕТСКА КАПА КГ - 03",
    "ПЕЛЕНИ ВИОЛЕТА ДК ЕРДРАЈ 16+кг ВЛ.МАРАМ.",  # a diaper weight class
])
def test_no_explicit_unit_has_no_size(raw):
    assert parse_size(raw) is None
