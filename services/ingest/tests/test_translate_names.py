"""translate_silver_names.py's deterministic scoring, on real pairs from the
2026-10-08 test runs."""

import pytest

import translate_silver_names as T
from translate_silver_names import agree, checks, content, has_word, strip_codes, unsupported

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


# strip_codes: real model output from the 2026-10-12 out-of-scope run
@pytest.mark.parametrize("name,en,want", [
    ("ТАЊИР ЦВЕТ", "Flower plate 23*2cm CY4656080", "Flower plate 23*2cm"),
    ("Топлинки женски", "Toplinki women's fingerless gloves S224-7 D0725", "Toplinki women's fingerless gloves"),
    ("Новогодишен ранер", "New Year runner АЏ717250", "New Year runner"),
    ("Чаша", "Glass 52402 94", "Glass"),
    ("За девојче 25-30", "Girls shoes 25-30 S95-72 V.09.23", "Girls shoes 25-30"),
    ("Марама", "Scarf (47062-1-10)", "Scarf"),
    ("Пластична IVA", "IVA plastic container 2.25L 1442", "IVA plastic container 2.25L"),
    # kept: codes in the name, sizes, dimensions, ranges, counts
    ("Детска за плажа C201-4 S0525", "Children's beach hat C201-4 S0525", None),
    ("Бришач AERO PRAKSIS 45SM 30045", "Aero Praksis windshield wiper 45SM 30045", None),
    ("Пенкало 2711", "Pen 2711 0.5mm", None),
    ("Свеќник Д10 црн метал", "Candle holder D10 black metal 5×Ø22", None),
    ("Чаршав", "Birthday tablecloth 1.37 m x 1.83 m", None),
    ("ДИВЕЛЛА 500г", "Divella spaghetti No. 6 500g", None),
    ("Галакси А15", "Samsung Galaxy A15 128GB", None),
    ("Сет", "3-in-1 set", None),
    ("Чевли", "Shoes size 38", None),
])
def test_strip_codes(name, en, want):
    assert strip_codes(en, name) == (want or en)


# unsupported: a small lexicon in build_lexicon's shape (sources, gives);
# the English is real 2026-10-12 output
LEXICON = (
    {"rake": {"гребл"}, "funnel": {"инк"}, "chair": {"стол", "фотељ"}, "towel": {"пешкир"},
     "rope": {"јаж"}, "holder": {"држач"}, "year": {"годин"}, "summer": {"лет"}, "glas": {"чаш"}},
    {"свеќник": {"holder", "candle"}, "душек": {"mattres"}},
)


@pytest.mark.parametrize("name,raw,en,want", [
    ("Јаже жичано", "ЈАЖЕ Жичано 10М.", "Wire rake 10m", ["rake"]),
    ("Бурдем Фиока за лажици голема", "ФИОКА ЗА ЛАЖИЦИ ГОЛЕМА БУРДЕМ", "Burdem large funnel for spoons", ["funnel"]),
    ("Чаршав за роденден", "ЧАРШАВ ЗА РОДЕНДЕН 1.37м*1.83 90903", "Birthday chair 1.37 m x 1.83 m", ["chair"]),
    ("ДУШЕК ЗА ПЛАЖА", "ДУШЕК ЗА ПЛАЖА - САМЕР ЕСЕНТИАЛ", "Samer Essential beach towel", ["towel"]),
    # supported: source in the name, a stem that usually gives the word, a source inside a longer word
    ("Јаже", "ЈАЖЕ 10М", "Rope 10m", []),
    ("Украсен свеќник", "УКРАСЕН СВЕЌНИК EK189-29", "Decorative candle holder", []),
    ("Новогодишен ранер", "НОВОГОДИШЕН РАНЕР", "New Year runner", []),
    ("Во форма на фотеља", "ТАБУРЕТКА ВО ФОРМА НА ФОТЕЉА", "Stool in chair shape", []),
    ("Хелло, Суммер!", "ХЕЛЛО, СУММЕР! - БОЕНКА", "Hello, Summer! book", []),   # carried over
])
def test_unsupported_word(name, raw, en, want):
    assert unsupported(name, raw, en, None, None, LEXICON) == want


def test_category_words_count_as_support():
    assert unsupported("Пешкир", "ПЕШКИР", "Towel holder", None, "Holders & hooks", LEXICON) == []


def test_unsupported_word_is_a_hard_flag():
    assert "word not in listing: rake" in checks("Јаже жичано", None, None, "ЈАЖЕ Жичано 10М.", "Wire rake 10m",
                                                 lexicon=LEXICON)


class _Rows:
    def __init__(self, rows):
        self.rows = rows

    def execute(self, *_):
        return self.rows


def test_glossary_skips_known_wrong_pairs():
    # 12 rows teach стак -> pistachio and glass alike; only the wrong pair
    # (GLOSSARY_WRONG, from the 2026-10-21 review) is dropped
    rows = [(str(i), "Стак Чаша 200мл", "Pistachio Glass 200ml", None, None) for i in range(12)]
    g = T.build_glossary(_Rows(rows), set())
    assert T.en_token("pistachio") not in g[T.stem("стак")][1]
    assert T.en_token("glass") in g[T.stem("стак")][1]
