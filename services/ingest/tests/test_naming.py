import pytest

from build_catalog import build_canonical_name, format_product_name, name_from_raw


def test_name_from_raw_drops_size_and_codes():
    assert name_from_raw("ЦРВЕН СИРЕЊЕ 400Г DU-307") == "Црвен сирење"


def test_name_from_raw_drops_brand_words():
    assert name_from_raw("ЈОГУРТ ВЕРЕ 1.5Л", ["Верея"]) == "Јогурт"


def test_name_from_raw_decodes_spar_latin_keyboard():
    assert name_from_raw("SIREWE BELO 200GR") == "Сирење бело"


def test_name_from_raw_all_codes_falls_back_to_raw():
    assert name_from_raw("ФАУ-2") == "Фау-2"


def test_canonical_name_has_size_and_no_raw_size_text():
    assert build_canonical_name(None, None, None, 250, "g", raw_string="SIREWE BELO 250GR") == "Сирење Бело 250г"


def test_canonical_name_brand_words_dropped_from_variant():
    assert build_canonical_name("Рио Кафе", "Кафе Екстра", None, 200, "g") == "РИО КАФЕ Екстра 200г"


def test_canonical_name_multipack_next_to_size():
    name = build_canonical_name("Рио Кафе", None, None, 200, "g", 4, raw_string="КАФЕ ЕКСТРА РИО 200Г")
    assert name == "РИО КАФЕ Екстра 4x200г"


def test_canonical_name_count_unit_is_kom():
    # 1,450 silver names ended "...66count" (2026-11-04)
    assert build_canonical_name("Персил", "Капсули Пауер", None, 66, "count") == "ПЕРСИЛ Капсули Пауер 66ком"


def test_canonical_name_decimal_size_not_padded():
    from decimal import Decimal
    assert build_canonical_name("Бренд", "Мляко", None, Decimal("41.500"), "ml") == "БРЕНД Мляко 41.5мл"


def test_canonical_name_without_raw_text_is_unbranded_placeholder():
    # the placeholder exists for rows with nothing to name; rows with a raw
    # string must never produce it
    assert build_canonical_name(None, None, None, None, None) == "(unbranded)"


@pytest.mark.parametrize("raw", ["SIREWE BELO 200GR", "ЦРВЕН СИРЕЊЕ 400Г DU-307", "ФАУ-2"])
def test_canonical_name_from_raw_never_unbranded(raw):
    assert "(unbranded)" not in build_canonical_name(None, None, None, None, None, raw_string=raw)


# display form (user rule 2026-10-12): brand first in capitals, every other
# word capitalized, sizes/codes as written with units lowercased
@pytest.mark.parametrize("name, brand, english, expected", [
    ("Дав Оригинал 150мл", "Дав", False, "ДАВ Оригинал 150мл"),
    ("Пауланер пиво буре 5.5% 5Л", "Пауланер", False, "ПАУЛАНЕР Пиво Буре 5.5% 5л"),
    ("Ким 30г Рајска Градина", "Рајска Градина", False, "РАЈСКА ГРАДИНА Ким 30г"),
    ("Улкер чизи биг бенг со кикирики", "Улкер", False, "УЛКЕР Чизи Биг Бенг Со Кикирики"),
    ("Пешкир за на плажа 90х170", None, False, "Пешкир За На Плажа 90х170"),
    ("4x Прилепска Пиварница Газоза 1250мл", "Прилепска Пиварница", False, "ПРИЛЕПСКА ПИВАРНИЦА Газоза 4x1250мл"),
    ("Чоко-банана десерт", "Хит (сладолед)", False, "ХИТ Чоко-Банана Десерт"),
    ("ЛЕД сијалица USB", "Брајтрон", False, "БРАЈТРОН ЛЕД Сијалица USB"),
    ("Dove Original deodorant spray 150мл", "Dove", True, "DOVE Original Deodorant Spray 150мл"),
    ("Ulker Cheesy Big Bang peanut crackers", "Ülker", True, "ÜLKER Cheesy Big Bang Peanut Crackers"),
    ("LED bulb 11W Brajtron", "Brajtron", True, "BRAJTRON LED Bulb 11W"),
    ("(unbranded)", None, False, "(unbranded)"),
    # the brand in the other script, an accent or one typo still counts as the brand
    ("Maks Polenta 450г", "Max", True, "MAX Polenta 450г"),
    ("Садиа пилешки џигер 1кг", "Садија", False, "САДИЈА Пилешки Џигер 1кг"),
    ("Тафт балзам за коса 150 мл", "Тафт", False, "ТАФТ Балзам За Коса 150 мл"),
    ("Round hair combs 2 pcs", None, True, "Round Hair Combs 2 pcs"),
    ("Клинко ВЦ гел", "Клинко", False, "КЛИНКО ВЦ Гел"),
    ("Фа део спреј Фреш&Фри 150мл", "Фа", False, "ФА Део Спреј Фреш&Фри 150мл"),
    # found in the 100-row trial, 2026-10-12
    ("Јунешко мелено свежо 450г 450г", None, False, "Јунешко Мелено Свежо 450г"),
    ("Перутнина Птуј Со надкоп. Перут. 1кг 1000г", "Перутнина Птуј", False, "ПЕРУТНИНА ПТУЈ Со Надкоп. Перут. 1000г"),
    ("Кариока 12/1 12ком", "Кариока", False, "КАРИОКА 12ком"),
    ("2x Даблинер Мед 2х700мл Шише 700мл", "Даблинер", False, "ДАБЛИНЕР Мед Шише 2x700мл"),
    ("Whisky The Dubliner Honey 2 x 700 ml", "Dubliner", True, "DUBLINER Whisky The Honey 2 x 700 ml"),
    ("VITAMINKA ORIGINAL CAESAR SAUCE 330G", "Vitaminka", True, "VITAMINKA Original Caesar Sauce 330g"),
    ("7 Days Croissant Mini Cherry", "7Days", True, "7DAYS Croissant Mini Cherry"),
    ("Адлер БЛЕНДЕР СЕЦКО AD 4082", "Адлер", False, "АДЛЕР Блендер Сецко AD 4082"),
    ("Чаша ЛЕД 15 ЦМ", None, False, "Чаша ЛЕД 15 цм"),
    ("Полнач Брз Двоен 38В", None, False, "Полнач Брз Двоен 38В"),  # р is a vowel
    ("ЕМГ ЦРН ЧАЈ 400г", "ЕМГ", False, "ЕМГ Црн Чај 400г"),
    ("Натура Терапи TURMERIC Натура Терапи", "Натура Терапи", False, "НАТУРА ТЕРАПИ Turmeric"),
    ("15х15х10 плетена,платно,метал", None, False, "15х15х10 Плетена,Платно,Метал"),
    ("Винстон Х Стил Силвер", "Винстон", False, "ВИНСТОН Х Стил Силвер"),
    ("TORTIQA MEXICANA FIT 390G", "Tortina", True, "TORTINA Tortiqa Mexicana Fit 390g"),
    ("4x Синалко Кола 4/1 1250мл", "Синалко", False, "СИНАЛКО Кола 4x1250мл"),
    ("Кикирики Бако непечени кг", "Бако", False, "БАКО Кикирики Непечени кг"),
    ("Кеса за пијалок бр. 6 Унивел", "Унивел", False, "УНИВЕЛ Кеса За Пијалок бр. 6"),
    ("Olive extra virgin glass olive oil 1L", "Olive", True, "OLIVE Extra Virgin Glass Olive Oil 1l"),
    ("Clear Active Clean Men Shampoo 360мл", "Clear", True, "CLEAR Active Clean Men Shampoo 360мл"),
    ("PALETTE ICC RF3", "Palette", True, "PALETTE ICC RF3"),
    ("BUSY USB-C Charger 25W", "Busy", True, "BUSY USB-C Charger 25W"),
    ("Womens Summer Pajama Set XL-XXL", None, True, "Womens Summer Pajama Set XL-XXL"),
    ("PFANNER Cocktail C+D+A 2l", "Pfanner", True, "PFANNER Cocktail C+D+A 2l"),
    ("NEXT Joy Sour Cherry Nectar 1.5l PET", "Next", True, "NEXT Joy Sour Cherry Nectar 1.5l PET"),
    ("Hula Hoop For Women GSBH 5 Days", None, True, "Hula Hoop For Women GSBH 5 Days"),
    # found in the random check after the full run, 2026-10-12
    ("Имлек -ЧОКОЛАДО 40г", "Имлек", False, "ИМЛЕК Чоколадо 40г"),
    ("Есенс GLOSY JELLY-Есенс", "Есенс", False, "ЕСЕНС Glosy Jelly"),
    ("Стикери -Благодарам-", None, False, "Стикери Благодарам"),
    ("Зимско средство за стакло -20С 5л", None, False, "Зимско Средство За Стакло -20С 5л"),
    ("Bella Farm Milk 1.5% UHT", "Bella Farm", True, "BELLA FARM Milk 1.5% UHT"),
    ("BOMBAY SAPPHIRE Star OF 0.7l", "Bombay Sapphire", True, "BOMBAY SAPPHIRE Star Of 0.7l"),
])
def test_format_product_name(name, brand, english, expected):
    spellings = {"Max": ["Макс"], "Садија": ["Sadia"]}.get(brand)
    assert format_product_name(name, brand, english, spellings) == expected


@pytest.mark.parametrize("name, brand, english", [
    ("4x Прилепска Пиварница Газоза 1250мл", "Прилепска Пиварница", False),
    # found by a second full pass, 2026-10-12: the capital brand made the whole name look all-caps
    ("Palette ICC RF3", "Palette", True),
    ("Rémy Martin XO 0.7l", "Rémy Martin", True),
    ("VITAMINKA ORIGINAL CAESAR SAUCE 330G", "Vitaminka", True),
])
def test_format_product_name_is_idempotent(name, brand, english):
    once = format_product_name(name, brand, english)
    assert format_product_name(once, brand, english) == once


def test_alias_that_is_not_a_spelling_keeps_product_words():
    # "РИО КАФЕ КУБАНИТА" cached as an alias of Рио Кафе deleted "Cubanita"
    got = format_product_name("Rio Cubanita Coffee 200г", "Rio Caffe", True, ["Рио Кафе", "РИО КАФЕ КУБАНИТА"])
    assert got == "RIO CAFFE Cubanita Coffee 200г"
    assert format_product_name("Дукатела Млечен Класик", "Дукат", False, ["Dukat", "ДУКАТЕЛА"]) == "ДУКАТ Дукатела Млечен Класик"


@pytest.mark.parametrize("brand, variant, raw, expected", [
    # the model's variant left out the product type (new KAM listings, 2026-10-12)
    ("Жито Лукс", "Бел Сечен", "ЛЕБ БЕЛ СЕЧЕН 470ГР ЖИТО ЛУКС", "ЖИТО ЛУКС Леб Бел Сечен"),
    ("Прего", "Со Фаш.шницла", "ГРАШАК СО ФАШ.ШНИЦЛА ПРЕГО 400ГР", "ПРЕГО Грашак Со Фаш.шницла"),
    # an unresolved brand_raw is a product word ("ЌЕБЕ МИКРОСОФТ" = a microfibre blanket)
    (None, "110*140см", "ЌЕБЕ МИКРОСОФТ 110*140СМ", "Ќебе Микрософт"),
    # a word glued to its size keeps the word
    ("Дав", None, "РЕГЕНЕРАТОР ЗА КОСА200МЛ КОЛОР КЕР", "ДАВ Регенератор За Коса Колор Кер"),
])
def test_canonical_name_keeps_the_product_word(brand, variant, raw, expected):
    assert build_canonical_name(brand, variant, None, None, None, raw_string=raw, brand_words=["МИКРОСОФТ"]) == expected


@pytest.mark.parametrize("brand, brand_raw, raw, expected", [
    # the chain spells the brand its own way (Dim/Zurmarket, 2026-10-20: "ГОУ ОН Го Протеински Бар")
    ("Гоу Он", "ГО ОН", "ГО ОН ПРОТЕИНСКИ БАР 33% ЧОКОЛАДО 50ГР", "ГОУ ОН Протеински Бар 33% Чоколадо"),
    ("Швеппес", "ШВЕПС", "ШВЕПС ТОНИК 1Л", "ШВЕППЕС Тоник"),
    ("Био Космос", "БИОКОСМОС", "ПУТЕР ОД КИКИРИКИ БИОКОСМОС 200Г", "БИО КОСМОС Путер Од Кикирики"),
    # not a spelling of the brand: a product line, or an extra product word
    ("Дукат", "ДУКАТЕЛА", "ДУКАТЕЛА МЛЕЧЕН КЛАСИК", "ДУКАТ Дукатела Млечен Класик"),
    ("Аква Дејон", "АКВА ДЕЈОН ПЛУС", "АКВА ДЕЈОН ДЕСТИЛИРАНА ВОДА ПЛУС", "АКВА ДЕЈОН Дестилирана Вода Плус"),
])
def test_canonical_name_drops_the_chains_brand_spelling(brand, brand_raw, raw, expected):
    assert build_canonical_name(brand, None, None, None, None, raw_string=raw, brand_words=[brand_raw]) == expected


def test_packaging_label_not_repeated():
    name = build_canonical_name(None, None, "Стаклен", 1000, "ml", raw_string="САД СТАКЛЕН СО КАПАК 1000ЦЦ")
    assert name.count("Стаклен") == 1


def test_plastic_label_only_on_liquids_not_pvc_items():
    # the model tags every plastic thing "plastic"; "Пластично шише" fits a drink only
    assert "Шише" not in build_canonical_name(None, None, "plastic", None, None,
                                              raw_string="КУТИЈА-ДОСИЕ ПВЦ СО ЛАСТИК 33х25")
    assert "Шише" not in build_canonical_name(None, None, "plastic", 6500, "ml",
                                              raw_string="КУТИЈА ПВЦ ЗА СКЛАДИРАЊЕ 6.5л")
    assert "Пластично Шише" in build_canonical_name("Кока Кола", None, "plastic", 1500, "ml",
                                                    raw_string="КОКА КОЛА 1.5Л ПЕТ")


# 2026-11-05: 3,199 of 3,923 "Шише" names had no bottle in the listing: the
# model's "glass"/"plastic" is the material, and it guesses
@pytest.mark.parametrize("brand, packaging, size, unit, raw, expected", [
    ("Венец", "glass", 750, "ml", "ВЕНЕЦ ТЕМЈАНИКА КОРИА 0.75Л", "ВЕНЕЦ Темјаника Кориа 750мл"),
    ("Елеа", "glass", 1000, "ml", "МАСЛО МАСЛИНОВО ЕЛЕА 1Л СТАКЛО", "ЕЛЕА Масло Маслиново Шише 1000мл"),
    ("Швепс", "plastic", 500, "ml", "ШВЕПС БИТЕР ПЕТ 0,5Л", "ШВЕПС Битер Пластично Шише 500мл"),
    ("Скопско", "can", 500, "ml", "СКОПСКО ПИВО ЛИМЕНКА 0.5Л", "СКОПСКО Пиво Лименка 500мл"),
    ("Олимп", "glass", 700, "g", "ОЛИМП ЦРНИ МАСЛИНКИ ТЕГЛА 700ГР", "ОЛИМП Црни Маслинки Тегла 700г"),
    ("Котањи", "glass", 45, "g", "ЦИМЕТ МЕЛЕН КОТАЊИ 45Г СТАКЛЕНКА", "КОТАЊИ Цимет Мелен Тегла 45г"),
    ("Ким", "glass", 360, "g", "КИМ ЏЕМ ОД ШИПИНКА 360 ГР", "КИМ Џем Од Шипинка 360г"),
    ("Спар", "plastic", None, None, "SIREWE BIENO SPAR VAKUM", "СПАР Сирење Биено Вакум"),
    (None, "glass", None, None, "МИНИ СТАКЛЕНА ЧАША ЗА АКРИЛ ГЕЛ", "Мини Стаклена Чаша За Акрил Гел"),
    ("Бурдем", "plastic", 2500, "ml", "КУТИЈА ФРИГО 2.5 Л Д-287 3785 БУРДЕМ", None),
])
def test_packaging_label_only_when_stated(brand, packaging, size, unit, raw, expected):
    name = build_canonical_name(brand, None, packaging, size, unit, raw_string=raw, brand_words=[brand or ""])
    if expected is None:
        assert "Шише" not in name
    else:
        assert name == expected


def test_name_from_raw_keeps_a_shade_number_before_the_size():
    # dm 2026-11-08: "11" read as the number of "35Г" ("1" + "35Г" is a size)
    assert name_from_raw("ЈОАНА КОЛОР ШАМПОН КАФЕНА 11 35Г", ["ЈОАНА"]) == "Колор шампон кафена 11"
    # number and unit written apart still go
    assert name_from_raw("ЛЕБ БЕЛ 400 Г") == "Леб бел"


@pytest.mark.parametrize("raw,keep_latin,expected", [
    ("Акција БУКОВКА СВЕЖА 300 ГР", False, "Буковка свежа"),
    ("МОРКОВИ МЛАДИ ПАРЧЕ (Р)", False, "Моркови млади парче"),
    ("*ГРАНД АРОМА 500Г КАФЕ", False, "Гранд арома кафе"),
    ("СОМУН ТРКАЛЕЗЕН 160гр -50%", False, "Сомун тркалезен"),
    ("МЛЕКО 2-3% 1Л", False, "Млеко 2-3%"),
    ("ROK 12.2026 HOLLE 7351 POWER", True, "Holle power"),
    ("ROK BEB.1402 MESANO OVOSJE kasa", True, "Mesano ovosje kasa"),
    ("ROKFOR SIR 100g", True, "Rokfor sir"),
    ("МАЈОНЕЗ КИМ 50МЛ КЕСА(КРАТОК РОК)", False, "Мајонез ким кеса"),
    ("(КРАТОК РОК) ЧОКОЛАДНИ ПРАЛИНИ ПЕРГАЛЕ 117ГР ОВОШЕН МИКС", False, "Чоколадни пралини пергале овошен микс"),
    ("КРАТОК РОКЕР ЏЕМ", False, "Краток рокер џем"),
])
def test_name_from_raw_drops_shelf_notes(raw, keep_latin, expected):
    assert name_from_raw(raw, keep_latin=keep_latin) == expected
