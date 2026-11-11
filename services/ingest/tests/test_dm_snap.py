"""dm_snap.py: linking dm OCR misreadings to known silver rows. Pairs are
real readings from 2026-11-08."""

import pytest

import dm_snap


@pytest.mark.parametrize("raw, expected", [
    ('НЕГА НА ТЕЛО Заиоб--" |БАЛЕА ТУШ ГЕЛ 300МЛ', "БАЛЕА ТУШ ГЕЛ 300МЛ"),
    ("КОСА ЛИВЕ ФАРБА", "ЛИВЕ ФАРБА"),
    ("ЛОРЕАЛ шампон 250Мл", "ЛОРЕАЛ ШАМПОН 250МЛ"),
])
def test_clean(raw, expected):
    assert dm_snap.clean(raw) == expected


@pytest.mark.parametrize("a, b, same", [
    ("ДМБИОЧАЈ КАМИЛИЦА", "ДМ БИО ЧАЈ КАМИЛИЦА", True),       # glued words
    ("РАЈСАП ЧИПС 60Г", "РАЈС АП ЧИПС 60Г", True),
    ("АЛНАТУРА ОВЕС ПИЈАЛОК", "АЛНАТУРА МАНГО ПИЈАЛОК", False),  # another flavour
    ("БАЛЕА ДЕО СПРЕЈ", "БАЛЕА ДЕО РОЛ ОН", False),            # another form
    ("ЗАБНА ПАСТА ЈАГЛЕН", "ЗАБНА ПАСТА", False),               # a word missing
])
def test_words_agree(a, b, same):
    assert dm_snap.words_agree(a, b) is same


def test_text_match_needs_same_numbers_and_a_lead():
    known = ["ЕСЕНС КАРМИН 01", "ЕСЕНС КАРМИН 02", "БАЛЕА ТУШ ГЕЛ КРУША 300МЛ"]
    prices = [199, 199, 89]
    # shade 01 vs 02: numbers differ, never linked
    assert dm_snap.text_match("ЕСЕНС КАРМИН 03", 199, known, prices)[0] is None
    # one letter off, same price
    assert dm_snap.text_match("БАЛЕА ТУШ ГЕЛ КРУШ А 300МЛ", 89, known, prices)[0] == 2
    # a fragment is never matched
    assert dm_snap.text_match("- 1", 89, known, prices)[0] is None
