"""Set listings (sets.py): gift / bundle / None from the raw text, and the
gold rule that a set never shares a product with the plain one. Real
listings; no database."""

import pytest

from build_gold_products import SilverItem, compatible_groups
from sets import plain, set_conflict, set_kind


@pytest.mark.parametrize("raw, kind", [
    # several paid products at one price
    ("ТИКВЕШ СЕТ СМЕДЕРЕВКА 2X1Л + КОЖУВЧАНКА 2X1.5Л", "bundle"),
    ("VINO SMEDEREVKA 2h1L+KOЖUVЧANKA 2H1.5L", "bundle"),  # Spar: no set word, a size on each side
    ("ЛА РИВЕ СЕТ ЕДП 90МЛ+ГЕЛ ЗА ТУШИРАЊЕ ЗА ЖЕНИ", "bundle"),
    ("ПЕРСИЛ УНИВЕРЗАЛ 80П 6КГ + ПЕРВОЛ КОЛОР 1Л", "bundle"),
    ("ФИНЛАНДИЈА 0.7Л + 2* ШВЕПС ТОНИК 0.33Л", "bundle"),
    ("НИВЕА СЕТ ЖЕНСКИ НУРИШ. МЛЕКО+ГЕЛ КУТИЈА", "bundle"),  # a gel in a box, not a box gift
    ("СЕТ ПАНТЕН РЕПЕАР&ПРОТЕКТ ШАМПОН 400МЛ+3ММ 220МЛ", "bundle"),
    ("АРОМА СЕТ КАВИЈАР КРЕМА 50МЛ&ГЕЛ ЗА ТУШИРАЊЕ 400МЛ", "bundle"),
    # one product plus something free or an accessory
    ("НЕСКАФЕ КЛАСИК 200ГР+ПОДАРОК ЧАША", "gift"),
    ("СЕТ НУТРИНО ОВОШНО ПИРЕ 3Х180ГР+ПОДАРОК ТЕГЛИЧКА 190ГР", "gift"),
    ("АРОКСОЛ ЕЛЕКТРИЧЕН АПАРАТ+РЕФИЛ ГРАТИС", "gift"),
    ("ЈЕГЕРМАЈСТЕР 0.7Л + 2 ЧАШИ СЕТ", "gift"),
    ("VODKA ABSOLUT BLU 0.7L 40% + 2 ЧAШI", "gift"),  # Spar mixes scripts
    ("СЕТ КАФЕ ГРАНД ГОЛД 2*200гр+ФИЛЏАН", "gift"),
    # not a set
    ("ДЕТОЛ СРЕДСТВО ЗА БАЊА 500 МЛ + 250 МЛ ГРАТИС", None),  # bonus pack
    ("МАРГАРИН ДИЕТ480Г+240ГРАТИС", None),
    ("ЗАЧИН ЗАЧИНАЛ 300Г 250Г+50Г ПОДАРОК АЛКАЛОИД", None),
    ("МИСИРКИН НАРЕЗОК 400ГР+10% ГРАТИС БАНАТ", None),
    ("ВОДА ГОРСКА НЕГАЗИРАНА 1.5л 5+1 ГРАТИС", None),  # N+1 multipack
    ("ЛЕНОР 1Л+ЛЕНОР 1Л", None),  # the same item twice
    ("ПЕЧУРКИ+ПАВЛАКА", None),  # a flavour
    ("ГРАНТС СКОЧ ВИСКИ 700мл+КУТИЈА", None),  # a gift box is the pack
    ("СЕТ ПИВО АМСТЕЛ ПРЕМИУМ 4Х0.5Л ЛИМЕНКА", None),
    ("ИДЦ СЕТ РОУЗ", None),
])
def test_set_kind(raw, kind):
    assert set_kind(raw) == kind


@pytest.mark.parametrize("raw, is_plain", [
    ("ВОДКА ФИНЛАНДИЈА 0.7Л", True),
    ("АРОКСОЛ ЕЛЕКТРИЧЕН АПАРАТ+РЕФИЛ", False),  # something after a '+'
    ("SET MERSI 250GR SO VINO 0.75L", False),
    ("ВИСКИ ГРАНТС ФЕМИЛИ 0.7л СО ДВЕ ЧАШИ 40%", False),
    ("XIN BIFETER 700ML 40% SO ЧAШA", False),
    ("АФРОДИТАСЕТ ЈОЈОБА ТУШ ГЕЛИМЛЕКО ЗА ТЕЛО", False),  # glued set word
])
def test_plain(raw, is_plain):
    assert plain(raw) is is_plain


def test_set_conflict_needs_a_set_and_a_plain_side():
    assert set_conflict(["ВОДКА ФИНЛАНДИЈА 0.7Л"], ["ФИНЛАНДИЈА 0.7Л + 2* ШВЕПС ТОНИК 0.33Л"])
    assert set_conflict(["НЕСКАФЕ КЛАСИК 200ГР+ПОДАРОК ЧАША"], ["КАФЕ НЕСКАФЕ КЛАСИК 200Г ЛИМЕНКА"])
    # chains print one set differently: an unclear listing joins a set
    assert not set_conflict(["СЕТ БОНБОНИЕРА МЕРСИ 250ГР + ВИНО ИЗВОРНО 750МЛ"], ["SET MERSI 250GR SO VINO 0.75L"])
    assert not set_conflict(["ДУЕЛ ТЕЧЕН ДЕТЕРГЕНТ 2.45Л"], ["ДУЕЛ ТЕЧЕН ДЕТЕРГЕНТ УНИВЕРЗАЛ 2450 МЛ"])


def _item(chain, raw):
    return SilverItem(id=raw, chain_id=chain, raw_string=raw, category_id="c", unit_type="volume", size_value=2450.0,
                      size_unit="ml", package_size=1, brand_id="duel", brand_raw=None, sale_type="")


def test_compatible_groups_keeps_a_set_apart():
    # 2026-11-12: four chains' detergent + softener sets sat in the plain Duel detergent
    items = [_item("zito", "ТЕЧЕН ДЕТЕРГЕНТ ДУЕЛ 2.45л УНИВЕРЗАЛ"),
             _item("ramstore", "ДУЕЛ ТЕЧЕН ДЕТЕРГЕНТ УНИВЕРЗАЛ 2450 МЛ"),
             _item("vero", "СЕТ ДЕТЕРГЕНТ ДУЕЛ ТЕЧЕН УНИВЕРЗАЛ 2.45Л+ОМЕКНУВАЧ ЛОТУС 1.6Л"),
             _item("kam", "СЕТ ТЕЧЕН ДЕТЕР.2450МЛ+ОМ ЕК. 1600МЛ ДУЕЛ")]
    groups = compatible_groups(items)
    assert sorted(sorted(i.chain_id for i in g) for g in groups) == [["kam", "vero"], ["ramstore", "zito"]]
