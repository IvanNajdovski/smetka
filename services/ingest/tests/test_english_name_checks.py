"""Real names from the review of 2026-12-28."""

import pytest

from english_name_checks import size_problem, untranslated_words


def _names(*extra):
    """Eight names that translate алпска and eight that keep ајвар, plus the ones under test."""
    good = [(f"t{i}", f"Алпска Салама {i}", f"Alpine Salami {i}", None, None) for i in range(8)]
    kept = [(f"k{i}", f"Ајвар Благ {i}", f"Ajvar Mild {i}", None, None) for i in range(8)]
    return good + kept + list(extra)


def test_a_word_other_names_translate_is_flagged():
    bad = ("x", "ПЕКАБЕСКО Алпска Салама Ф75 750г", "PEKABESKO Alpska Salami F75 750g", "Пекабеско", "Pekabesko")
    assert untranslated_words(_names(bad), kept=set()) == {"x": ["алпска"]}


def test_accents_do_not_hide_it():
    extra = [(f"g{i}", f"Кашкавал {i}", f"Kashkaval Cheese {i}", None, None) for i in range(8)]
    bad = ("x", "Кашкавал Кравји", "Kaškaval Cow", None, None)
    assert untranslated_words(_names(*extra, bad), kept=set()) == {"x": ["кашкавал"]}


def test_kept_words_brands_and_rare_words_are_not_flagged():
    brand = ("b", "АЛПСКА Сирење 200г", "ALPSKA Cheese 200g", "Алпска", "Alpska")
    rare = ("r", "Пафлак Чаден", "Paflak Smoked", None, None)
    word = ("w", "Салама Алпска", "Salami Alpska", None, None)
    assert untranslated_words(_names(brand, rare, word), kept={"алпска"}) == {}
    assert set(untranslated_words(_names(brand, rare, word), kept=set())) == {"w"}


@pytest.mark.parametrize("mk, en, expected", [
    ("ГУАМ Ладна Кал Од Алги 500г", "GUAM Cold Algae Mud", "missing"),
    ("ДОНТОДЕНТ Течност За Уста Јуниор 500мл", "DONTODENT Mouthwash Junior 300ml", "differs"),
    ("ЏОРДАН Четка За Заби Степ Бај Степ 6-9Г", "JORDAN Step By Step 6-9Y Toothbrush", None),  # an age
    ("МОНИН Микс Маи Таи 1 л", "MONIN Mai Tai Mix 1000ml", None),
    ("Соја Сос 0,5л", "Soy Sauce 0.5l", None),
    ("ЛОЈД Чај Зелен И Малина 20x1.5г", "LLOYD Green Tea And Raspberry 30g", None),  # the total
    ("ГУАМ Ботокс Ампули 10x2мл", "GUAM Botox Ampoules", "missing"),
    ("Сет Шампон 250мл + Балсам 200мл", "Shampoo 250ml + Conditioner Set", None),  # sets aren't compared
    ("Брокула", "Broccoli", None),
    ("Брокула 1кг", None, "missing"),
])
def test_size_problem(mk, en, expected):
    assert size_problem(mk, en) == expected
