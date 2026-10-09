"""translate_silver_names.py's deterministic scoring, on real pairs from the
2026-10-08 test runs."""

import pytest

from translate_silver_names import agree, checks, content, has_word

AGREE = [
    ("Gordon's gin with shot glass 700ml", "Gordon's gin 700ml with glass", "Gordon's"),
    ("Axe Deo Africa 150ml", "Axe Africa Deodorant 150ml", "Axe"),
    ("Ballantine's 7 Year Old Bourbon whisky", "Ballantine's 7 Year Old Bourbon Barrel Whiskey", "Ballantine's"),
    ("Birthday candle No. 2", "Number 2 Birthday Candle", None),
    ("Duel Aurora Borealis fabric softener 1600ml", "Duel Aurora Borealis Softener 1600ml", "Duel"),
]
DISAGREE = [
    ("Metal shower head with 3 functions", "Metal trash can with 3 functions", None),
    ("Calzona mushroom slices 600g bag", "Calzona Mushroom Fillets 600g", "Calzona"),
    ("PVC mosquito repellent coil", "Insect Stick PVC", None),
    ("Zdravje pancake 170g", "Zdravje Radovo Pancerota 170g", "Zdravje"),
]


@pytest.mark.parametrize("a,b,ben", AGREE)
def test_agree(a, b, ben):
    assert agree(content(a, ben), content(b, ben))


@pytest.mark.parametrize("a,b,ben", DISAGREE)
def test_disagree(a, b, ben):
    assert not agree(content(a, ben), content(b, ben))


@pytest.mark.parametrize("en,want", [
    ("Children's mechanical moving dog toy", "mechanism"),
    ("Essence Soft Touch eye shadow 07", "eyeshadow"),
    ("Podravka peaches in syrup", "peach"),
])
def test_has_word_forms(en, want):
    assert has_word(en, want)


GLOSSARY = {"лубениц": ("лубеница", ["watermelon"]), "бигор": ("бигор", ["limescale"])}


def test_glossary_flags_a_missed_word():
    flags = checks("Пируло сладолед лубеница", None, None, "5x ПИРУЛО СЛАДОЛЕД ЛУБЕНИЦА",
                   "Pirulo strawberry ice cream", GLOSSARY)
    assert any(f.startswith("glossary: лубеница") for f in flags)


def test_glossary_ignores_digits_glued_to_a_word():
    # "40мед" is 40 medium, not мед (honey)
    flags = checks("Орал-Б 40мед", None, None, "ORAL-B 40MED", "Oral-B 40 medium", {"мед": ("мед", ["honey"])})
    assert not any(f.startswith("glossary") for f in flags)


def test_implied_one_is_not_an_invented_number():
    flags = checks("Печени несолени кг", None, None, "ПЕЧЕНИ НЕСОЛЕНИ КГ", "Roasted unsalted hazelnuts 1kg")
    assert not any(f.startswith("number") for f in flags)


@pytest.mark.parametrize("name,en,left", [
    ("Пафлак свеж", "Fresh pork пафлак", True),
    ("Марлборо TAЧ 6MG", "Marlboro TAЧ 6MG", True),               # Latin T, A + Cyrillic Ч
    ("Бум Бокс ШУМ.ОВ.КОК 300г", "Boom Box oat granola ШУМ.ОВ.КОК 300g", True),
    ("ЗА АЛАТ АСР2012 16", "Tool storage box АСР2012 16", False),  # a model code
    ("Коро Кеса П.12п", "Koro small bag П.12п", False),
])
def test_cyrillic_left_in_english(name, en, left):
    flags = checks(name, None, None, name.upper(), en)
    assert any(f.startswith("cyrillic left") for f in flags) is left
