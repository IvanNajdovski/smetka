"""flag_gold_sizes: why a gold name and its size columns disagree, and the
readings offered on the /admin/to-review Sizes tab."""

import pytest

from flag_gold_sizes import classify, mark_suggested, name_size, options, price_outlier


@pytest.mark.parametrize("name, value, unit, pack, reason", [
    ("Јогурт 1кг", 1000, "g", 1, None),
    ("Кафе 24x18г", 18, "g", 24, None),
    ("Безопасни Игли 60/1", 60, "count", 1, "note"),
    ("Чоколадо 100g", 100, "g", 1, "latin_unit"),
    ("Сок 1л", 1000, "g", 1, "unit_differs"),
    ("Кафе 24x18г", 18, "g", 1, "pack_differs"),
    ("Кафе 432г", 18, "g", 24, "total_not_split"),
    ("Брашно 1кг", 500, "g", 1, "value_differs"),
    ("Кеси 24/1", None, None, 1, "note_no_size"),
    ("Кеси", None, None, 1, None),
    ("ФИНО Кеси За Смет Изи 35л 30ком", 30, "count", 1, None),  # the last size is the one that counts
])
def test_classify(name, value, unit, pack, reason):
    assert classify(name, value, unit, pack) == reason


def test_name_size_reads_the_last_size():
    assert name_size("Вреќи 60л 10ком") == (10.0, "count", 1, "ком")
    assert name_size("Кафе 24x18г") == (18.0, "g", 24, "г")
    assert name_size("Кафе") is None
    assert name_size("ЕМСАЛ Средство За Паркет 750мл + 250мл") == (1000.0, "ml", 1, "мл")
    assert name_size("ЈУМИС Пуканки Кофа 200гр+40гр") == (240.0, "g", 1, "гр")


def test_options_are_distinct_and_labelled():
    opts = options("Кафе 432г", (18, "g", 24), ["KAFE 24X18G", "KAFE 24*18GR"])
    assert opts[0] == {"value": 18.0, "unit": "g", "packageSize": 24, "source": "stored"}
    assert {"value": 432.0, "unit": "g", "packageSize": 1, "source": "name"} in opts
    assert len(opts) == len({(o["value"], o["unit"], o["packageSize"]) for o in opts})


def test_suggested_only_for_a_clear_winner():
    # coffee sachet 18г at 20 den vs a 432г box reading: typical 1,000 den/kg
    opts = [{"value": 18.0, "unit": "g", "packageSize": 1, "source": "stored"},
            {"value": 432.0, "unit": "g", "packageSize": 1, "source": "name"}]
    mark_suggested(opts, 20.0, {"g": 1000.0})
    assert [o["suggested"] for o in opts] == [True, False]
    assert opts[0]["pricePerUnit"] == 1111.1
    # both readings plausible: no suggestion
    opts = [{"value": 500.0, "unit": "g", "packageSize": 1, "source": "stored"},
            {"value": 400.0, "unit": "g", "packageSize": 1, "source": "name"}]
    mark_suggested(opts, 100.0, {"g": 220.0})
    assert not any(o["suggested"] for o in opts)
    # readings in different units are never compared, even with typical prices
    opts = [{"value": 3.0, "unit": "count", "packageSize": 1, "source": "stored"},
            {"value": 3000.0, "unit": "ml", "packageSize": 1, "source": "name"}]
    mark_suggested(opts, 75.0, {"count": 43.0, "ml": 158.0})
    assert not any(o["suggested"] for o in opts)
    # no typical price for the unit: no suggestion
    opts = [{"value": 10.0, "unit": "count", "packageSize": 1, "source": "stored"},
            {"value": 60000.0, "unit": "ml", "packageSize": 1, "source": "name"}]
    mark_suggested(opts, 100.0, {})
    assert not any(o["suggested"] for o in opts)


def test_price_outlier():
    # wine set stored as 0.75ml at 2,245 ден: 2,993,333 ден/l against 665
    assert price_outlier(2245.0, 0.75, "ml", 1, {"ml": 665.0})
    # pumpkin oil at 17x sunflower oil: a real price gap, not flagged
    assert not price_outlier(469.0, 250.0, "ml", 1, {"ml": 108.5})
    assert not price_outlier(None, 250.0, "ml", 1, {"ml": 108.5})
    assert not price_outlier(100.0, 250.0, "ml", 1, {})


def test_name_size_skips_olive_calibres():
    assert name_size("ЛАТРОВАЛИС Каламата Маслинки 161-180 кг") is None
    assert name_size("ТОП Маслинка Каламата 161-180 500г") == (500.0, "g", 1, "г")


def test_name_size_skips_piece_weight_ranges():
    assert name_size("АДРИУС Ослич 150г-250г") is None
    assert name_size("СЛОГА Риба Ослич Хек 80-150г 1кг") == (1000.0, "g", 1, "кг")
