"""Real listings from each chain (docs/chain-listing-texts.md)."""

import datetime as dt

import pytest

from chain_text_report import markers, report


@pytest.mark.parametrize(
    "chain,text,want",
    [
        ("vero", "(КРАТОК РОК) ПУДИНГ МУЛЕР СО ПРЕЛИВ ОД ЦРЕША 450ГР", ["short-dated"]),
        ("vero", "БУЃОЛА ПИК ВРБОВЕЦ СЛАЈС 80ГР(КРАТОК РОК)", ["short-dated"]),
        ("vero", "МАШКА МАИЦА КРАТОК РАКАВ БЕЛА ОЗТАС 6002", []),
        ("zegin", "ROK 02.2027 VEGAN PROTEIN BAR so", ["short-dated"]),
        ("zegin", "ROK RI@OLINO 150 gr (PODRROK)", ["short-dated"]),
        ("zegin", "ROK CHAGA VO PRAV 125gr.", ["short-dated"]),
        ("spar", "ROK 0.5L JABOLKO", []),
        ("ramstore", "РОК СОК ПРАСКА МАНДАРИНА 0.5Л", []),
        ("zito", "ЛЕБ ДОН ДОН ПАЛЕРМО 400гр -50%", ["reduced"]),
        ("tinex", "МИЛКА АЛПИНЕ ЧОКОЛАДО 90ГР 50% НАМАЛУВАЊЕ", ["reduced"]),
        ("spar", "PILE NP PTUJ 1.6KG -30%", ["reduced"]),
        ("spar", "PILE GRIL CEKIN SVEЖO 30% POPUST", ["reduced"]),
        ("spar", "PILE.KOPAN SO NADK PP 500-600GR SVEЖO30%", ["reduced"]),
        ("spar", "GAUDA OLDENBURG 45%", []),
        ("tinex", "КОУКАКИС КЕФИР 330МЛ РОК", ["short-dated"]),
        ("tinex", "СОК ЈАБОЛКО И КИВИ 0.5Л РОК", []),
        ("montenegro", "СОК ЈАБОЛКО И КИВИ 0.5Л РОК", []),
        ("vero", "ВИСКИ ГЛЕНЛИВЕТ 18 ЈО 0.7Л - 40%", []),
        ("vero", "ВИСКИ ФОР РОУСИС СМАЛ БАЧ - 45%", []),
        ("eurofarm", "ВЕЛЕДА серум капки со вит.Ц за намалување пори 30мл", []),
        ("dim", "ЗЕЛКА 2КЛАСА НАМАЛЕНА 1КГ", ["reduced", "class"]),
        ("montenegro", "ЖЕНСКИ СЕТ 0150 НАМАЛДИ НЗР", []),
        ("vero", "КАФЕ ГРАНД ИНСТАНТ 2 ВО 1 КЛАСИК 14ГР", []),
        ("stokomak", "акција СИРЕЊЕ КАМЕМБЕРТ 120гр", ["reduced"]),
        ("kam", "ЧОКО.АЛПИКО 100ГР АКЦИЈА", ["promotion copy"]),
        ("zegin", "TESTER MAL LUVUM WITCH HAZEL", ["not for sale"]),
    ],
)
def test_markers(chain, text, want):
    assert markers(chain, text) == want


def test_report_names_what_is_not_flagged_and_what_is_new():
    today = dt.date(2026, 12, 24)
    old = [("zito", f"ЛЕБ {i}гр", False, dt.date(2026, 9, 1)) for i in range(3)]
    new = [("zito", f"ЛЕБ {i}гр -30%", False, dt.date(2026, 12, 20)) for i in range(5)]
    out = "\n".join(report(old + new, 30, today))
    assert "reduced: 5, 5 NOT flagged" in out
    assert "-9%$ 5" in out and "^ЛЕБ" not in out
