"""ramstore_labels.py: texts copied from real ramstoredodoma.com.mk pages (2026-12-26)."""

import pytest

from ramstore_labels import fits, language, parse_description, parse_page, reviewed


def test_six_unlabelled_lines():
    got = parse_description(
        "<p>КАШКАВАЛ<br />СИРЕЊЕ 51%, КОНЦЕНТРАТ ОД ОБЕЗМАСНЕТО МЛЕКО, ПУТЕР<br />1 ГОДИНА<br />2-6С"
        "<br />МЕГЛЕ<br />ДАУТИ КОМЕРЦ</p>")
    assert got == {
        "description": "КАШКАВАЛ", "ingredients": "СИРЕЊЕ 51%, КОНЦЕНТРАТ ОД ОБЕЗМАСНЕТО МЛЕКО, ПУТЕР",
        "shelf_life": "1 ГОДИНА", "storage": "2-6С", "maker": "МЕГЛЕ", "importer": "ДАУТИ КОМЕРЦ"}


def test_headed_lines_win_over_position():
    got = parse_description(
        "<p></p><p>Опис на производ:Скопско Smooth</p><p>Состав:Bода, јачменов слад</p>"
        "<p>Рок на употреба:ОЗНАЧЕН НА ПАКУВАЊЕТО</p><p>Производител:ПИВАРА СКОПЈЕ АД</p>")
    assert got["ingredients"] == "Bода, јачменов слад"
    assert got["maker"] == "ПИВАРА СКОПЈЕ АД"


def test_fresh_meat_type_is_not_ingredients():
    got = parse_description(
        "<p>ЈУНЕШКИ МУСКУЛ КГ.<br />ВИД НА ПРОИЗВОД: СВЕЖО РАЗЛАДЕНО ЈУНЕШКО МЕСО.<br />14 ДЕНА<br />ДО +4°С"
        "<br />РАМСТОРЕ<br />ЗЕМЈА НА ПОТЕКЛО: АВСТРИЈА</p>")
    assert "ingredients" not in got
    assert got["product_type"].endswith("ЈУНЕШКО МЕСО.")


def test_empty_line_keeps_the_order():
    got = parse_description("<p>БЕЛО ВИНО<br />СМЕДЕРЕВКА<br />НЕОГРАНИЧЕН<br /><br />ВИНАРИЈА СТОБИ<br />ПИВАРНИЦА</p>")
    assert "storage" not in got
    assert got["maker"] == "ВИНАРИЈА СТОБИ"


@pytest.mark.parametrize("block", ["<p>0<br />0<br />0<br />0<br />0<br />0</p>", "<p>Суво пенливо вино</p>", ""])
def test_fillers_and_free_text_give_nothing(block):
    assert parse_description(block) == {}


def test_yuscii_letters_are_decoded():
    got = parse_description("<p>УЗО<br />ANASON [E330]<br />NEOGRANI~EN<br />SE ~UVA NA SUVO MESTO<br />PERNOD<br />SAMANTA</p>")
    assert got["ingredients"] == "ANASON [E330]"
    assert (got["shelf_life"], got["storage"]) == ("NEOGRANIČEN", "SE ČUVA NA SUVO MESTO")


@pytest.mark.parametrize(
    "name, category, description, ok",
    [
        ("СМИРНОФ РЕД 0.7Л", "ВОДКА", "БЕЛОТО ВИНО FONTAINE DU SUD Е ИДЕАЛНО БАЛАНСИРАНА КУПАЖА", False),
        ("АРГЕТА ПАШТЕТА ЛОСОС 95 ГР", "ПАШТЕТИ", "ПАШТЕТА ОД ЛОСОС", True),
        ("АБЦ КРЕМ СИРЕЊЕ КЛАСИК 100Г", "ТОПЕНО И КРЕМ СИРЕЊЕ", "ЕКСТРА МАСЕН СИРЕН НАМАЗ", True),
        ("МИНИ УЗО 2Л", "РАКИЈА-УЗО", "УЗО МИНИ 2Л", True),
    ],
)
def test_fits(name, category, description, ok):
    assert fits({"name": name, "categories": [category], "description": description}) is ok


def test_language():
    assert language("ВОДА, СОЛ, E250") == "mk"
    assert language("AQUA, CETEARYL ALCOHOL") is None


def test_parse_page():
    page = (
        '<meta property="og:title" content="&#x41C;&#x415;&#x413;&#x41B;&#x415; 150Г" />'
        '<meta property="og:image" content="/images/thumbs/1.jpeg" />'
        '<li itemprop="itemListElement" itemscope><a itemprop="item"><span itemprop="name">СИРЕЊЕ </span></a></li>'
        '<span class="value" itemprop="sku" id="sku-1">10350064</span>')
    got = parse_page(page, "https://ramstoredodoma.com.mk/x")
    assert (got["sku"], got["name"], got["categories"]) == ("10350064", "МЕГЛЕ 150Г", ["СИРЕЊЕ"])
    assert got["image"] == "https://ramstoredodoma.com.mk/images/thumbs/1.jpeg"
    assert "ingredients" not in got
    assert parse_page("<title>Пребарај</title>", "x") is None


def test_reviewed_pages_win_over_the_word_check():
    verdict = reviewed()
    assert sum(verdict.values()) == 364 and list(verdict.values()).count(False) >= 22
