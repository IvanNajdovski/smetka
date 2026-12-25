"""brand_rules.BRAND_RULES on real listings. A rule with a None target says
the alias text is a descriptor there: the row gets no brand."""

import pytest

from brand_rules import _COMPILED, is_blocked_brand_name, rule_drops_brand


def rule_target(brand_en: str, raw: str) -> str | None:
    """The target of the first rule for brand_en that matches raw, or brand_en."""
    for frm, rx, to in _COMPILED:
        if frm == brand_en and rx.search(raw):
            return to
    return brand_en


# 2026-11-12 reference spot-check: КРАНЧИ is Bonavita's muesli line, and a
# plain "crunchy" on baklava, a breaded burger, a wafer and peanut butter
@pytest.mark.parametrize("raw", [
    "МУСЛИ КРАНЧИ ОВОШЈЕ 375гр. БОНАВИТА",
    "МУСЛИ КРАНЧИ СО МЕД И ЛЕШНИЦИ 750гр.",
    "КРАНЧИ МУСЛИ МАЛИНА&КАПИНА 600 ГР.",
    "КРАНЧИ БАНАНА & ЧОКОЛАДО + ЦА + МГ 375ГР",
    "КРАНЧИ МАЛИНА + КАПИНА + ЦА + МГ 375ГР",
])
def test_crunchy_muesli_keeps_the_brand(raw):
    assert rule_target("Crunchy", raw) == "Crunchy"


@pytest.mark.parametrize("raw", [
    "БАКЛАВА КРАНЧИ НУТЕЛА ПАРЧЕ",
    "ПАНИРАН КРАНЧИ ПИЛЕШКИ БУРГЕР 1 КГР",
    "ТО ГО КРАНЧИ ВАФЕР ЛЕШНИК 23ГР",
    "PUTER KRANЧI OD KIKIRITKI 350 GR SPAR",
])
def test_crunchy_elsewhere_is_no_brand(raw):
    assert rule_target("Crunchy", raw) is None


def test_rule_drops_brand():
    assert rule_drops_brand("some-id", None)
    assert not rule_drops_brand(None, None)
    assert not rule_drops_brand("some-id", "other-id")


# 2026-12-08: Freshmatic listings the "ЕРВИК"/"AIRVIK" aliases sent to Air Wick
@pytest.mark.parametrize("raw", [
    "ЕАРВИК ФРЕШМАТИК РЕФИЛ ЛАВАНДА",
    "AIRVIK FREШ MATIK REF. 2/1 VANILA",
    "ЕРВИК РЕФИЛ СПРЕЈ ФРЕШМАТИК БЕЛИ ЦВЕТОВИ 250МЛ",
    "ЕАРВИК ФРЕШМАТ РЕФИЛ МАГНОЛИЈА 250",
    "АИРВИК РЕШМАТИК ВАНИЛА И ОРХИДЕЈА",
    "АИРВИК РЕФИЛ КАШМИР/ВАНИЛА 250МЛ",
    "ЕАРВИК РЕФИЛ МИСТИК 250МЛ",
    "АИРВИК РЕЗЕРВА 250мл",
    "AIRVIK APARAT FREШ MATIK LAVANDA",
])
def test_freshmatic_line(raw):
    assert rule_target("Air Wick", raw) == "Freshmatic"


@pytest.mark.parametrize("raw", [
    "ФРЕШМАТИК ЕРВИК РЕФИЛ 2*19мл ДУО ПАК",
    "ЕРВИК МИСТ АПАРАТ ФРЕШМАТИК ВАНИЛА 20МЛ",
    "АИРВИК ЕЛ. ОСВЕЖ. РЕФИЛ 19мл",
    "ОЗОНЕР ЕРВИК 250 МЛ",
    "AIRVIK SPREJ 237ML FREШ PUMPA",
    "АИРВИК АКТИВ ФРЕШ АПАРАТ ВАНИЛА 228МЛ",
    "АИР ВИК СЕТ ОЗОНЕРИ 3Х300МЛ",
])
def test_air_wick_stays(raw):
    assert rule_target("Air Wick", raw) == "Air Wick"


# 2026-12-10 brand review: each rule on the listings that prompted it
@pytest.mark.parametrize("brand, raw, target", [
    # Osogovski: Jogo Merkur's own dairy brand, and Yogo's cheeses
    ("Jogo Merkur", "KAШKAVAL KRAVJI OSOGOV.VAKUM JOGO MER", "Osogovski"),
    ("Jogo Merkur", "KAШKAVAL OVЧI EKSKLUZIV JOGO MERKUR", "Osogovski"),
    ("Yogo", "СИРЕЊЕ ЈОГО ОВЧО ЕКСКЛУЗИВ КАНТИЧКА 850ГР", "Osogovski"),
    ("Mediterraneo", "КАШКАВАЛ МЕШАН МЕДИТЕРАНО", "Osogovski"),
    # Podravka's lines
    ("Podravka", "3+1 ПОДРАВКА ПУДИНГ ВАНИЛА 37ГР", "Dolcela"),
    ("Podravka", "PRAШOK ZA PECIVO 12GR 6/1  PODRAVKA", "Dolcela"),
    ("Podravka", "PRELIV ZA TORTA 13GR PODRAVKA", "Dolcela"),
    ("Podravka", "(КРАТОК РОК) НУДЛИ ПОДРАВКА ФИНИ-МИНИ СИМПЛИ ГОВЕДСКИ 355ГР", "Fini-Mini"),
    ("Podravka", "MAKARONI TALIANETA 160GR KARBONARA PODRA", "Talianetta"),
    ("Podravka", "TUNA VO MASL.MASLO 160G PODRAVKA", "Eva"),
    # ... but not its Lino and Čokolino cereals (vanilla, protein)
    ("Podravka", "ЛИНО ВАНИЛИНО 200 ГР.ПОДРАВКА", "Podravka"),
    ("Podravka", "ЧОКОЛИНО ПОДРАВКА ПРОТЕИН 330ГР", "Podravka"),
    ("Podravka", "HRANA ЧOKOLINO PROTEIN 350GR PODRAVKA", "Podravka"),
    # Nescafé capsules are Dolce Gusto
    ("Nescafé", "*НЕСКАФЕ ДОЛЧЕ ГУСТО КОРТАДО 16Х6.3Г", "Dolce Gusto"),
    ("Nescafé", "NESKAFE DOLCE GUSTO CORTADO ESPRESSO 30S", "Dolce Gusto"),
    # "жилет" is any razor: other makers' razors
    ("Gillette", "БИК ЖИЛЕТ 3 СЕНЗИТИВ 12/1", "Bic"),
    ("Gillette", "BRIЧ SUPERMAKS M 3noжa AT160", "Super Max"),
    ("Gillette", "БРИЧ ОНЕ БЛЕЈД ЕЛЕКТРИЧЕН ЗА МАЖИ 360 ЖИЛЕТ 5 ВО 1", "OneBlade"),
    # "ханзапласт" is any plaster
    ("Hansaplast", "DOCTOR'S EKONOMIC hanzaplast 6x25", "Doctor's"),
    ("Hansaplast", "DOCTOR S PELIKAN hanzaplast x10", "Doctor's"),
    ("Hansaplast", "HANZAPLAST HEPI KIDS A20 7407", "Hepi Flast"),
    # Violeta's diapers are Double Care, its laundry capsules Vesh
    ("Violeta", "GRATIS VIOLETA 4 DABL CARE AIR DRY", "Double Care"),
    ("Violeta", "VIOLETA DK AIR DRY PELENI 7-18/60 + подарок", "Double Care"),
    ("Violeta", "KAPSULI ZA ALIШTA VIOLETA 42/1 KOLOR", "Vesh"),
    # "КИМ" is also caraway: the spice makers' packets
    ("Kim", "КИМ 10 ГР.МАКС", "Max (food)"),
    ("Kim", "КИМ РАЈСКА ГРАДИНА 20Г", "Rajska Gradina"),
    ("Kim", "КИМ КОТАНИ 28 ГР", "Kotányi"),
    # "МБЈУТИ" is MBeauty's masks, and Zurmarket's spelling of MM Beauty's hair dye
    ("MBeauty", "МБЈУТИ ФАРБА 05", "MM Beauty"),
    ("MBeauty", "МБЈУТИ ФАРБА БР 21", "MM Beauty"),
    ("MBeauty", "МБЈУТИ БР00", "MM Beauty"),
    ("MBeauty", "МБЈУТИ МАСКА ПИЛ ОФ ЦРНА ДЕТОКС 3/1", "MBeauty"),
    ("MBeauty", "МБЈУТИ ТРАКИ ЗА НОС ЦРНИ ДЕТОКС 5/1", "MBeauty"),
    ("MBeauty", "МБЈУТИ МАСКА - ФОЛИЈА ЗА ЛИЦЕ СИЛВЕР 25МЛ", "MBeauty"),
])
def test_brand_review_rules(brand, raw, target):
    assert rule_target(brand, raw) == target


@pytest.mark.parametrize("brand, raw", [
    ("Hansaplast", "ХАНЗАПЛАСТ"),
    ("Hansaplast", "ДЕТСКИ ХАНЗАПЛАСТ 20/1"),
    ("Hansaplast", "ХАНЗАПЛАСТ 100/1 ТП110-5"),
    ("Hansaplast", "ХАНЗАПЛАСТ 100пар"),
    ("Kinder", "DOMAT KINDER REFUS"),
    ("Kim", "КИМ 10ГР"),
])
def test_brand_review_generic_words_get_no_brand(brand, raw):
    assert rule_target(brand, raw) is None


def test_bare_hansaplast_rule_is_fast_on_long_numbers():
    # the earlier nested-repeat form backtracked: 7.5 s on 24 digits
    import time
    start = time.perf_counter()
    rule_target("Hansaplast", "ХАНЗАПЛАСТ " + "1" * 60 + " X")
    assert time.perf_counter() - start < 0.5


# 2026-12-25: "ОЛИ" is short for Олимпус on dairy and juice; the book is no brand
@pytest.mark.parametrize("raw, brand", [
    ("ОЛИ ГРЧКИ ЈОГУРТ БЕЗ ЛАКТОЗА 0% 150ГР", "Olympus"),
    ("JOGURT OLI VISOKOPROTEINSKI 180GR PRASKA", "Olympus"),
    ("СОК ПРИРОДЕН ОД ЈАБОЛКО,АРОНИЈА,ГРОЗЈЕ И КАЛИНКА 1Л ОЛИ", "Olympus"),
    ("БУВОТ ОЛИ", None),
    ("KNIGA BUVOT OLI 12169", None),
    ("БК ОЛИ ГИФТ 3701,3702,3703,3Л,СР", "Oli"),
])
def test_oli(raw, brand):
    assert rule_target("Oli", raw) == brand


@pytest.mark.parametrize("name", ["Карапетковски", "К.ПЕТКОВСКИ", "Karapetkovski"])
def test_grower_is_never_a_new_brand(name):
    assert is_blocked_brand_name(name)
