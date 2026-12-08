"""find_line_splits: a product line split between its maker's brand and its
own (Lovita under both Рошен and Ловита, 2026-12-08). Offline: the matching
rules only; quality_checks' b16 test covers the database side."""

import pytest

import find_line_splits as f

BRANDS = {
    "roshen": ["Рошен", "Roshen"],
    "lovita": ["Ловита", "Lovita"],
    "zito": ["Жито Лукс", "Zito Luks"],
    "luks": ["Лукс", "Luks"],
    "bio": ["Био", "Bio"],
}


@pytest.mark.parametrize("filed, raw, named", [
    # the Lovita case, both ways and both scripts
    ("roshen", "РОШЕН ЛОВИТА БИСКВИТ ЧОКО ПОЛНЕЊЕ 127ГР", {"lovita"}),
    ("lovita", "РОШЕН ЛОВИТА БИСКВИТ СО ЧОКОЛАДО ПОЛНЕТО 127Г", {"roshen"}),
    ("lovita", "LOVITA JAFA ROШEN 135GR PORTOKAL", {"roshen"}),
    # a brand whose name is part of the listing's own brand isn't named
    ("zito", "PALENTA 500GR ЖITO LUKS", set()),
    # a whole word only: "Ловитаа" or "РОШЕНКО" are other words
    ("roshen", "РОШЕНКО ЛОВИТАА 100Г", set()),
    # too short to be told apart from an ordinary word
    ("roshen", "РОШЕН БИО ЧОКОЛАДО", set()),
])
def test_mentions(filed, raw, named):
    found = f.mentions(BRANDS, [(filed, raw)])
    assert {other for (_, other) in found} == named


def test_split_pairs_need_mentions_both_ways():
    listings = [
        ("roshen", "РОШЕН ЛОВИТА ЧОКО 150Г"), ("roshen", "КОЛАЧИ РОШЕН ЛОВИТА ЈАГОДА 168ГР"),
        ("lovita", "РОШЕН ЛОВИТА БРАУНИ ЧОКО 152ГР"), ("lovita", "LOVITA JAFA ROШEN 135GR MALINA"),
        # one way only: a set that holds another brand's product, not a split
        ("zito", "ЖИТО ЛУКС РОШЕН ПАКЕТ"), ("zito", "ЖИТО ЛУКС РОШЕН КУТИЈА"),
    ]
    assert f.split_pairs(f.mentions(BRANDS, listings)) == [("lovita", "roshen")]


def test_split_pairs_need_two_each_way():
    listings = [("roshen", "РОШЕН ЛОВИТА ЧОКО 150Г"),
                ("lovita", "РОШЕН ЛОВИТА БРАУНИ 152ГР"), ("lovita", "РОШЕН ЛОВИТА ЈАФА 135ГР")]
    assert f.split_pairs(f.mentions(BRANDS, listings)) == []


def test_reviewed_ok(tmp_path):
    p = tmp_path / "ok.txt"
    p.write_text("# checked\nРошен | Ловита\nno pipe here\n", encoding="utf-8")
    assert f.reviewed_ok(p) == {frozenset({"Рошен", "Ловита"})}
