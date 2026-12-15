"""Dim and Zurmarket (ceni.zur.mk) names arrive in an old 7-bit Macedonian
code page: letters come through as ASCII punctuation. Real names from the
2026-10-11 archive."""

import pytest

from parsers.ceni_zur import clean_name


@pytest.mark.parametrize("raw, expected", [
    ("БРАВО СОК САНИ ОРАН` 1.5Л", "БРАВО СОК САНИ ОРАНЖ 1.5Л"),
    ("ЛОСОС? ПОРЦИИ БЕЗ КО`А 2Х100ГР", "ЛОСОС ПОРЦИИ БЕЗ КОЖА 2Х100ГР"),
    ("СПАНА] БЕБИ САЛАТА 100Г", "СПАНАЌ БЕБИ САЛАТА 100Г"),
    ("ВАНИЛИН ШЕ}ЕР 10ГР ВИТАМИНКА", "ВАНИЛИН ШЕЌЕР 10ГР ВИТАМИНКА"),
    ("ФИНО ВРЕ}И ЗА |УБРЕ 160Л 10/1 ЦРНИ", "ФИНО ВРЕЌИ ЗА ЃУБРЕ 160Л 10/1 ЦРНИ"),
    ("\\УМБИР МЕЛЕН ХАРМОНИ ТЕГЛИЧКА 37Г", "ЃУМБИР МЕЛЕН ХАРМОНИ ТЕГЛИЧКА 37Г"),
    ("БУСТО КОЛА£И ВАНИЛИЦИ 300Г", "БУСТО КОЛАЧИ ВАНИЛИЦИ 300Г"),
    ("ВРАНЕЦ?ЦРВЕНО 1Л ДАЛВИНА", "ВРАНЕЦ ЦРВЕНО 1Л ДАЛВИНА"),
    ("РЕКСОНА ДЕО?! 150МЛ.КВАНТУМ", "РЕКСОНА ДЕО 150МЛ.КВАНТУМ"),
    ("ЛЕОНА!! СПОРТ КРЕМ КАКАО ПОСЕН 350ГР", "ЛЕОНА СПОРТ КРЕМ КАКАО ПОСЕН 350ГР"),
    ("Ј&В ВИСКИ 1Л", "Ј&В ВИСКИ 1Л"),
    ("ДР ЕТКЕР ЏЕМФИКС 2:1 25Г", "ДР ЕТКЕР ЏЕМФИКС 2:1 25Г"),
])
def test_clean_name(raw, expected):
    assert clean_name(raw) == expected


@pytest.mark.parametrize("blob", [
    b'{"success": false, "data": "Invalid request"}',
    b'"error"',
    b'{"success": true, "data": []}',
])
def test_error_reply_page_is_skipped(blob):
    # Zurmarket's 2026-12-11 parse failed the whole chain-day on one page
    # like this ("'str' object has no attribute 'get'").
    from parsers.ceni_zur import parse
    assert parse(blob) == ([], 0)


def test_rows_page_still_parses():
    from parsers.ceni_zur import parse
    cells = ["1", "МЛЕКО 1Л", "65.00", "65.00", "/", "Да", "70.00",
             "65.00 Попуст: 7.14%", "Промоција", "Важи до:<br>31.12.2026"]
    html = "<tr>" + "".join(f"<td>{c}</td>" for c in cells) + "</tr>"
    import json
    rows, unavailable = parse(json.dumps({"success": True, "data": {"html": html}}).encode())
    assert unavailable == 0 and rows[0]["raw_string"] == "МЛЕКО 1Л" and rows[0]["is_promo"]
