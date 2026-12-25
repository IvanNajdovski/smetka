"""Produce listed under its grower joins the ordinary product (user, 2026-12-25):
the text without the grower, the same-chain guard, and the grade (migration 0125)."""

import pytest

from build_gold_products import SilverItem, _same_listing
from build_silver_products import product_text
from grower_names import strip_grower


@pytest.mark.parametrize("raw, text", [
    ("СВЕЖИ КРАСТАВИЦИ К.ПЕТКОВСКИ", "КРАСТАВИЦИ"),
    ("КРАСТАВИЦА Б КАРАПЕТКОВСКИ", "КРАСТАВИЦА"),
    ("ЈАПОНСКО ЈАБОЛКО А КАРАПЕТКОВСКИ", "ЈАПОНСКО ЈАБОЛКО"),
    ("ЈАБОЛКО АЈДАРЕТ КАРАПЕТКОВСКИ Б КЛАСА", "ЈАБОЛКО АЈДАРЕТ"),
    ("ПРАЗ СНОПЧЕ 3/1 КАРАПЕТКОВСКИ А", "ПРАЗ СНОПЧЕ 3/1"),
    ("СВЕЖ МОРКОВ К. ПЕТКОВСКИ", "МОРКОВ"),
    ("КИВИ К.ПЕТКОВСКИ-КОРПА", "КИВИ КОРПА"),
    ("СВЕЖИ ПИПЕРКИ ЛУТИ К.ПЕТКОВСКИ - ПАРЧЕ", "ПИПЕРКИ ЛУТИ ПАРЧЕ"),
    ("ТИКВИЦА К.ПЕТКОВСКИ ПАРЧЕ", "ТИКВИЦА ПАРЧЕ"),
    # no grower: untouched, "СВЕЖ" and the grade included
    ("СВЕЖ ПИЛЕШКИ СТЕК 500ГР", "СВЕЖ ПИЛЕШКИ СТЕК 500ГР"),
    ("БАНАНА Б", "БАНАНА Б"),
    ("ВИНО ПЕТКОВСКИ 0.75Л", "ВИНО ПЕТКОВСКИ 0.75Л"),
])
def test_strip_grower(raw, text):
    assert strip_grower(raw) == text
    assert product_text("zito", raw, None) == text


def _item(raw: str) -> SilverItem:
    return SilverItem(id="", chain_id="zito", raw_string=raw, category_id="", unit_type=None, size_value=None,
                      size_unit=None, package_size=1, brand_id=None, brand_raw=None, sale_type="")


@pytest.mark.parametrize("grower, plain, same", [
    # a chain joins a product it is already in only with the same listing
    ("СВЕЖИ КРАСТАВИЦИ К.ПЕТКОВСКИ", "КРАСТАВИЦА", True),
    ("БАНАНА Б КАРАПЕТКОВСКИ", "БАНАНА", True),
    ("СВЕЖА ЗЕЛКА ЦРВЕНА К.ПЕТКОВСКИ", "ЗЕЛКА", False),
    ("ПИПЕР ЛУТ Б КАРАПЕТКОВСКИ", "ПИПЕР БЛАГ", False),
])
def test_same_chain_guard(grower, plain, same):
    assert _same_listing(_item(grower).raw_string, _item(plain).raw_string) is same


@pytest.mark.parametrize("slug, raw, grade, second", [
    ("zito", "БАНАНА Б КАРАПЕТКОВСКИ", 2, True),
    ("zito", "СЛИВА МОДРА Б К.ПЕТКОВСКИ", 2, True),
    ("zito", "ЈАБОЛКО АЈДАРЕТ КАРАПЕТКОВСКИ Б КЛАСА", 2, True),
    ("zito", "КОСТЕН Б КЛАСА", 2, True),
    ("zito", "КАРФИОЛ А К.ПЕТКОВСКИ", 1, False),
    ("zito", "ПРАЗ СНОПЧЕ 3/1 КАРАПЕТКОВСКИ А", 1, False),
    ("zito", "СВЕЖ ДОМАТ К.ПЕТКОВСКИ", None, False),
    # as before
    ("zito", "БАНАНА Б", 2, True),
    ("zito", "БАНАНА А", 1, False),
    ("vero", "ЈАБОЛКО 2 КЛАСА", 2, True),
    ("zito", "ВИТАМИН Б КОМПЛЕКС", None, False),
    ("vero", "БАНАНА Б", None, False),
])
def test_produce_grade(conn, slug, raw, grade, second):
    assert conn.execute("select produce_grade(%s, %s), is_second_class_listing(%s, %s)",
                        (slug, raw, slug, raw)).fetchone() == (grade, second)
