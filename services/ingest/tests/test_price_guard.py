"""price_guard and its use in gold matching: real wrong merges found in the
2026-12-22 brand reviews. No database."""
import pytest

import build_gold_products as bgp
import price_guard
from build_gold_products import SilverItem, _price_conflict, compatible_groups

NONFOOD, FOOD = "dept-home", "dept-food"


@pytest.fixture(autouse=True)
def departments(monkeypatch):
    monkeypatch.setattr(bgp, "_DEPARTMENT", {"home": NONFOOD, "food": FOOD})
    monkeypatch.setattr(bgp, "_NONFOOD_DEPARTMENTS", {NONFOOD})


def _item(chain, raw, price, brand=None, cat="home"):
    return SilverItem(id=raw, chain_id=chain, raw_string=raw, category_id=cat, unit_type=None, size_value=None,
                      size_unit=None, package_size=1, brand_id=brand, brand_raw=None, sale_type="", price=price)


@pytest.mark.parametrize("unbranded, branded, misfit", [
    # Vero's plain cable beside Bajsel's (one-chain brands, 2026-12-22)
    ((349, "ПРОДОЛЖЕН КАБЕЛ СО 4 ПРИКЛУЧОЦИ"), [(499, "БАЈСЕЛ ПРОДОЛЖЕН КАБАЕЛ СО 4 ПРИКЛУЧОЦИ 3М")], True),
    # KAM's own-brand Prosecco at 359 vs a plain one at 699
    ((699, "ПРОСЕКО ПЕНЛИВО ВИНО 0.75Л"), [(359, "ВИНО ПЕНЛИВО ПРОСЕКО БРУТ 11.5%АЛК 750МЛ")], True),
    # within 30%: the chain just doesn't print the brand (Lexus choco mix 99 vs 109)
    ((99, "ЧOKO MIKS 200 GR"), [(109, "ЛЕКСУС ЧОКОЛАДНИ БОМБОНИ МИКС 200ГР.")], False),
    # same model code, any price (Silel comb 8430945, 77 vs 127)
    ((77, "CESEL 8430945 + za tapiranje"), [(127, "ЧЕШЕЛ СИЛЕЛ ЗА ТАПИРАЊЕ 8430945")], False),
    # a size is no model code: 500 g on both says nothing
    ((319, "СОЈА СОС 500 МЛ"), [(429, "СОС АИКО ОД СОЈА 500МЛ")], True),
    # one branded listing near the price is enough
    ((129, "САЛВЕТИ ТИСЈУ 20/1"), [(299, "ДУНИ САЛВЕТИ А"), (125, "ДУНИ САЛВЕТИ Б")], False),
    # unknown or placeholder prices never conflict
    ((None, "ЛЕБ БЕЛ"), [(34, "ЖИТО ЈУГ ЛЕБ БЕЛ")], False),
    ((0.01, "ПОДАРОК"), [(34, "ЖИТО ЈУГ ЛЕБ БЕЛ")], False),
])
def test_unbranded_misfit(unbranded, branded, misfit):
    assert price_guard.unbranded_misfit(*unbranded, branded) is misfit


@pytest.mark.parametrize("a, b, misfit", [
    ((799, "FRIЖIDER PIKNIK 578 24L"), (1299, "PRENOSLIV FRI@IDER 24l-PLAV"), True),
    ((155, "БАТЕРИСКА ЛАМПА 3В"), (349, "БАТЕРИСКА ЛАМБА ЛЕД"), True),
    # the same mop refill, model 187 (2026-12-22)
    ((55, "РЕЗЕРВА ЗА ЏОГЕР 187"), (89, "РЕЗЕРВЕН МОП УНИВЕРЗАЛЕН-МОДЕЛ НП 187"), False),
    ((122, "РОЛЕР ЗА ЧИСТЕЊЕ ОБЛЕКА"), (150, "ROLER ZA ЧISTEWE ALIШTA"), False),
])
def test_nonfood_misfit(a, b, misfit):
    assert price_guard.nonfood_misfit(a, b) is misfit


def test_codes_skip_sizes():
    assert price_guard.codes("ДРЖАЧ 141312 500ГР 750 МЛ 2600W") == {"141312"}


def test_plain_listing_leaves_the_branded_group():
    bajsel = _item("ramstore", "БАЈСЕЛ ПРОДОЛЖЕН КАБАЕЛ СО 4 ПРИКЛУЧОЦИ 3М", 499, brand="bajsel")
    vero = _item("vero", "ПРОДОЛЖЕН КАБЕЛ СО 4 ПРИКЛУЧОЦИ", 349)
    groups = compatible_groups([bajsel, vero])
    assert sorted(len(g) for g in groups) == [1, 1]


def test_plain_listing_at_the_brand_price_stays():
    lexus = _item("dim", "ЛЕКСУС ЧОКОЛАДНИ БОМБОНИ МИКС 200ГР.", 109, brand="lexus", cat="food")
    spar = _item("spar", "ЧOKO MIKS 200 GR", 99, cat="food")
    assert len(compatible_groups([lexus, spar])) == 1


def test_unbranded_nonfood_splits_by_price():
    a = _item("spar", "FRIЖIDER PIKNIK 578 24L", 799)
    b = _item("vero", "PRENOSLIV FRI@IDER 24l-PLAV", 1299)
    c = _item("kam", "ФРИЖИДЕР ПРЕНОСЕН 24Л", 829)
    groups = sorted((sorted(i.chain_id for i in g) for g in compatible_groups([a, b, c])))
    assert groups == [["kam", "spar"], ["vero"]]


def test_unbranded_food_keeps_its_price_gap():
    # second class, a -50% sticker: the same product priced differently
    a = _item("zito", "ЛАЗАЊИ КГ. -50%", 274, cat="food")
    b = _item("tinex", "ЛАЗАЊИ ПЕЧЕНИ 1КГ", 449, cat="food")
    assert len(compatible_groups([a, b])) == 1


def test_fits_existing_price_conflict():
    members = [_item("ramstore", "БАЈСЕЛ ПРОДОЛЖЕН КАБАЕЛ СО 4 ПРИКЛУЧОЦИ 3М", 499, brand="bajsel")]
    assert _price_conflict(members, [_item("vero", "ПРОДОЛЖЕН КАБЕЛ СО 4 ПРИКЛУЧОЦИ", 349)])
    assert not _price_conflict(members, [_item("vero", "ПРОДОЛЖЕН КАБЕЛ СО 4 ПРИКЛУЧОЦИ", 469)])
    # a branded product merging into an unbranded one is checked the other way round
    assert _price_conflict([_item("vero", "ПРОДОЛЖЕН КАБЕЛ СО 4 ПРИКЛУЧОЦИ", 349)], members)
    # two unbranded non-food rows of different chains
    assert _price_conflict([_item("spar", "FRIЖIDER PIKNIK 578 24L", 799)], [_item("vero", "PRENOSLIV FRI@IDER 24l", 1299)])
    assert not _price_conflict([_item("zito", "ЛАЗАЊИ КГ.", 274, cat="food")], [_item("tinex", "ЛАЗАЊИ 1КГ", 449, cat="food")])
