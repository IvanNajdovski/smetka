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
