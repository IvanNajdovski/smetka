"""add_product_words.add_words on real names from the 2026-10-13 graded
samples, with a fixed vocabulary instead of one learned from the database."""

import pytest

import add_product_words as apw
from categorize import _script_normalize as norm


class FakeVocabulary(apw.Vocabulary):
    def __init__(self):
        self.nouns = {norm(w) for w in (
            "супа вино водка боја гел пудра вреќи маица женска душек подлога "
            "обувки кеса вакум маса пластична пижами јогурт сламки чаши кутија "
            "музички мешавина сад стик градинарско тегла стаклена марамици чоко замрзнувач правосмукалка "
            "шампањ тиква колачи").split()}
        self.stems = {w[:-1] for w in self.nouns if len(w) >= 4}
        self.brand_words = {norm("Подравка")}
        self.any_brand_word = {norm("Ети")}
        self.nouns.add(norm("Ети"))


V = FakeVocabulary()


@pytest.mark.parametrize("old, raw, brands, expected", [
    # the product noun goes right after the brand
    ("ПОДРАВКА Алпска Со Кокошкино Месо 67г", "СУПА ПОДРАВКА АЛПСКА СО КОКОШКИНО МЕСО 67Г", ["Подравка"],
     "ПОДРАВКА Супа Алпска Со Кокошкино Месо 67г"),
    # a noun keeps its "За ..." phrase
    ("ЕСЕНС 130", "PUDRA ZA LICE STIK 130-ESSENCE", ["Есенс"], "ЕСЕНС Пудра За Лице Стик 130"),
    # links chain
    ("бр. 37-38", "ОБУВКИ ЗА ВО ВОДА бр:37-38", [], "Обувки За Во Вода бр. 37-38"),
    # packaging after an inserted noun is part of the name
    ("За Облека", "ВАКУМ КЕСА ЗА ОБЛЕКА", [], "Вакум Кеса За Облека"),
    # a word glued by a dot is split; the object of a link never goes in alone
    ("Новогодишна 1ком", "ПРИНТ.ПОДЛОГА ЗА МАСА 1/1(НОВОГОДИШНА)", [], "Подлога За Маса Новогодишна 1ком"),
    # a leading product code is not the brand
    ("S0224 2112-04 A", "MAICA ЖENSKA S0224 2112-04 A", [], "Маица Женска S0224 2112-04 A"),
    # an adjective brings the noun after it
    ("Гитара", "МУЗИЧКИ ИНСТРУМЕНТ ГИТАРА", [], "Музички Инструмент Гитара"),
    ("34цм", "ГРАДИНАРСКО ЛОПАТЧЕ 34ЦМ", [], "Градинарско Лопатче 34цм"),
    # a packaging word that starts the listing is the product
    ("Рефус Шише", "ТЕГЛА СТАКЛЕНА РЕФУС", [], "Тегла Стаклена Рефус Шише"),
    # a gift after "+ ПОДАРОК" isn't the product
    ("ГОРЕЊЕ 142л", "ГОРЕЊЕ ЗАМРЗНУВАЧ 142 Л + ПОДАРОК ПРАВОСМУКАЛКА", ["Горење"], "ГОРЕЊЕ Замрзнувач 142л"),
    # never inside the packaging label
    ("Флуорес. 7023 Пластично Шише 100ком", "ПЛАСТИЧНИ СЛАМКИ ФЛУОРЕС.100/1 7023", [],
     "Флуорес. 7023 Сламки Пластично Шише 100ком"),
    # the row's own brand is the lead even when it fails the capitals test
    # word by word ("&", an initial, a leading digit)
    ("МОЕТ & ШАНДОН Розе 750мл", "ШАМПАЊ МОЕТ&ШАНДОН 750мл РОЗЕ", ["Моет & Шандон"],
     "МОЕТ & ШАНДОН Шампањ Розе 750мл"),
    ("К. ПЕТКОВСКИ За Печење", "ТИКВА ЗА ПЕЧЕЊЕ К.ПЕТКОВСКИ", ["К. Петковски"], "К. ПЕТКОВСКИ Тиква За Печење"),
    ("4 ЈУ Со Колаген 120г", "КОЛАЧИ 4 ЈУ СО КОЛАГЕН 120Г", ["4 Ју"], "4 ЈУ Колачи Со Колаген 120г"),
])
def test_add_words(old, raw, brands, expected):
    assert apw.add_words(old, raw, brands, V)[0] == expected


@pytest.mark.parametrize("old, raw", [
    # already complete
    ("ПОДРАВКА Супа Алпска 67г", "СУПА ПОДРАВКА АЛПСКА 67Г"),
    # another spelling of a word the name has ("Сунгер"/"Сунѓер")
    ("ЈОРК Сунѓер За Бањање 1106", "СУНГЕР ЗА БАЊАЊЕ ЈОРК 1106"),
    # a second word for what the name says ("Марамици"/"Марамчиња")
    ("ЛАЛИН Влажни Марамчиња 72/1", "МАРАМИЦИ ВЛАЖ. ЛАЛИН 72/1"),
    # a hyphen-joined listing word half of which the name has
    ("Женски Сатен Л-Хл", "ЖЕНСКИ ПИЖАМИ-САТЕН Л-ХЛ"),
    # an abbreviation ("ДЕТ.") never goes in
    ("Подлога За Тоалет", "ДЕТ. ПОДЛОГА ЗА ТОАЛЕТ"),
])
def test_nothing_to_add(old, raw):
    assert apw.add_words(old, raw, [], V) is None


@pytest.mark.parametrize("old, raw, brands, reason", [
    # a brand word further into the listing is a brand, not the product
    ("ПОП КЕК Тортичка 45г", "ЧОКО ТОРТИЧКА ПОП КЕК 45ГР ЕТИ", ["Поп Кек"], "inserted a brand word"),
    ("МЕЏИК СЕЈВЕР Бистра Пилешка Супа", "МАЏИК СЕЈВЕР ВАКУМ КЕСА 90*55ЦМ", ["Меџик Сејвер"],
     "old name has words the listing doesn't"),
])
def test_review_reasons(old, raw, brands, reason):
    _, _, reasons = apw.add_words(old, raw, brands, V)
    assert any(r.startswith(reason) for r in reasons)


def test_good_insert_is_not_flagged():
    _, _, reasons = apw.add_words("ГРАНДЕ Бело Шише 1500мл", "ВИНО ГРАНДЕ БЕЛО 1.5Л", ["Гранде"], V)
    assert reasons == []


@pytest.mark.parametrize("name, brands, expected", [
    ("ПОДРАВКА Супа Алпска 67г", ["Подравка"], True),
    ("ПОДРАВКА Алпска 67г", ["Подравка"], False),
    # the brand's own words don't count
    ("ВИНО ГРАНДЕ Бело", ["Вино Гранде"], False),
])
def test_has_product_noun(name, brands, expected):
    assert apw.has_product_noun(name, brands, V) is expected
