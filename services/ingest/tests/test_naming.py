import pytest

from build_catalog import build_canonical_name, name_from_raw


def test_name_from_raw_drops_size_and_codes():
    assert name_from_raw("ЦРВЕН СИРЕЊЕ 400Г DU-307") == "Црвен сирење"


def test_name_from_raw_drops_brand_words():
    assert name_from_raw("ЈОГУРТ ВЕРЕ 1.5Л", ["Верея"]) == "Јогурт"


def test_name_from_raw_decodes_spar_latin_keyboard():
    assert name_from_raw("SIREWE BELO 200GR") == "Сирење бело"


def test_name_from_raw_all_codes_falls_back_to_raw():
    assert name_from_raw("ФАУ-2") == "Фау-2"


def test_canonical_name_has_size_and_no_raw_size_text():
    assert build_canonical_name(None, None, None, 250, "g", raw_string="SIREWE BELO 250GR") == "Сирење бело 250g"


def test_canonical_name_brand_words_dropped_from_variant():
    assert build_canonical_name("Рио Кафе", "Кафе Екстра", None, 200, "g") == "Рио Кафе Екстра 200g"


def test_canonical_name_multipack_prefix():
    name = build_canonical_name("Рио Кафе", None, None, 200, "g", 4, raw_string="КАФЕ ЕКСТРА РИО 200Г")
    assert name == "4x Рио Кафе Екстра 200g"


def test_canonical_name_decimal_size_not_padded():
    from decimal import Decimal
    assert build_canonical_name("Бренд", "Мляко", None, Decimal("41.500"), "ml") == "Бренд Мляко 41.5ml"


def test_canonical_name_without_raw_text_is_unbranded_placeholder():
    # the placeholder exists for rows with nothing to name; rows with a raw
    # string must never produce it
    assert build_canonical_name(None, None, None, None, None) == "(unbranded)"


@pytest.mark.parametrize("raw", ["SIREWE BELO 200GR", "ЦРВЕН СИРЕЊЕ 400Г DU-307", "ФАУ-2"])
def test_canonical_name_from_raw_never_unbranded(raw):
    assert "(unbranded)" not in build_canonical_name(None, None, None, None, None, raw_string=raw)
