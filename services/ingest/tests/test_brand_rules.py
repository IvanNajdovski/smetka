"""brand_rules.BRAND_RULES on real listings. A rule with a None target says
the alias text is a descriptor there: the row gets no brand."""

import pytest

from brand_rules import _COMPILED, rule_drops_brand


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
