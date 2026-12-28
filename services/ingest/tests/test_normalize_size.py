import pytest

from normalize import parse_size


@pytest.mark.parametrize("raw, value, unit, unit_type", [
    ("МЛЕКО 250GR", 250.0, "g", "weight"),
    ("МЛЕКО 250ГР", 250.0, "g", "weight"),
    ("СОК 1.5L", 1500.0, "ml", "volume"),
    ("СОК 1,5Л", 1500.0, "ml", "volume"),
    ("ВОДА 500ML", 500.0, "ml", "volume"),
    ("ВОДА 500МЛ", 500.0, "ml", "volume"),
    ("СЕТ ЧАШИ ,4/1,540МЛ,ЦРН ЕФЕКТ", 540.0, "ml", "volume"),  # the comma isn't a decimal (read 1.54 ml)
    ("БРАШНО 2КГ", 2000.0, "g", "weight"),
    ("КОКА КОЛА 1.750МЛ", 1750.0, "ml", "volume"),  # period = thousands on ml/g
    # a bare КГ: sold by the kg, same as Ramstore's "1КГ"
    ("ДОМАТ ЦРВЕН КГ", 1000.0, "g", "weight"),
    ("ГАУДА ПАЛАДИН 48% КГ", 1000.0, "g", "weight"),
    ("ПЕКАРСКИ КОМПИР КГ.,", 1000.0, "g", "weight"),
    ("BANANI KG", 1000.0, "g", "weight"),
    ("ГРАШОК КГ. -50%", 1000.0, "g", "weight"),
    ("ОКТОПОД 4+ КГ", 1000.0, "g", "weight"),
    ("DOMATI REFUS", 1000.0, "g", "weight"),  # Spar: рефус = loose, by weight
    ("ЈАБОЛКА ГАЛА 1КГ (Р)", 1000.0, "g", "weight"),
    ("СОЛ СИТНА 1кгр. ЕВРОСОЛ", 1000.0, "g", "weight"),
    ("БПИ ПИЛЕШКО ИНЕРФИЛЕ СОЛЕНО 2кгр", 2000.0, "g", "weight"),
    ("ПИЈАЛОК ЕНЕРГЕТСКИ ГУАРАНА 0,5ЛИТ", 500.0, "ml", "volume"),
    ("ДЕСТИЛИРАНА ВОД 2 ЛИТ. АРЕОН 8231249", 2000.0, "ml", "volume"),
    ("KAPSULI ESPRESO 22 KOM SPAR N*1", 22.0, "count", "count"),
    ("ИНТЕСА ЛАК ЗА КОСА 300MЛ", 300.0, "ml", "volume"),      # Latin M
    ("ЧАША СО ЦЕВКА 370 ЦЦ", 370.0, "ml", "volume"),
    ("ЛЕГЕН КРУГ 10ЛТ", 10000.0, "ml", "volume"),
    # Zito: lowercase unit run into the next word
    ("КРЕКЕР ЕЛЕФАНТ ТВИСТ 80грКРОМИД КАРАМЕЛ.", 80.0, "g", "weight"),
    ("ВИНО ТИКВЕШ 187млТЕМЈАНИКА-СПЕЦ. СЕЛЕКШН", 187.0, "ml", "volume"),
])
def test_plain_sizes(raw, value, unit, unit_type):
    size = parse_size(raw)
    assert (size.value, size.unit, size.unit_type) == (value, unit, unit_type)
    assert size.package_count is None


@pytest.mark.parametrize("raw, value, count", [
    ("6h0.33l", 330.0, 6),
    ("САПУН 3x100ГР", 100.0, 3),
    ("ВИНДИНО ДЕСЕРТ МЛЕЧЕН 4*125грЛЕШНИК-ЧОКО", 125.0, 4),
])
def test_multipack(raw, value, count):
    size = parse_size(raw)
    assert (size.value, size.package_count) == (value, count)


@pytest.mark.parametrize("raw, count", [
    ("ПИВО 1,5Л 5+1 ГРАТИС", 6),
    ("ПИВО 5+1 ГРАТИС 1,5Л", 6),
    ("ЛИМОНАДА 4+2 0.5Л", 6),
    ("ЧИПС 18Г 8/1", 8),
])
def test_promo_and_n_of_one_packs(raw, count):
    size = parse_size(raw)
    assert size.package_count == count


# razor refills counted by name; model numbers and razor+cartridge sets aren't counts
@pytest.mark.parametrize("raw, value", [
    ("ЖИЛЕТ МАК3 ЈАГЛЕН 4 РЕЗЕРВИ", 4.0),
    ("ЖИЛЕТ МАK 3 РЕГУЛАР 2 РЕЗЕРВИ", 2.0),
    ("МАХ 3 РЕГУЛАР 8 ПАТРОНИ", 8.0),
    ("ЖИЛЕТ МАК 3 4РЕФИЛ", 4.0),
    ("ЖИЛЕТИ ЖИЛЕТ МАЧ 3 ЧАРКИ 4ЦТС", 4.0),
    ("ЖILETE MAЧ 3 REZERVA 4 PATRONA.", 4.0),
    ("ЖИЛЕТ МАХ 3 РЕЗЕРВИ", None),
    ("ЖИЛЕТЕ МАХ 3 ДРШКА СО 2 ПАТРОНИ", None),
    ("ЖИЛЕТИ ЖИЛЕТЕ МАК 3СТАРТ РАЧКА+3 РЕЗЕРВИ", None),
    ("ЖILETE MAЧ 3 DRШKA 2 PATRONA.", None),
    ("ЖИЛЕТ СО 2 РЕЗЕРВИ-АЛОЕ ВЕРА", None),
    ("ЖИЛЕТ СЕНЗОР КОМФОРТ + 8 ПАТРОНИ", None),
    ("ЖИЛЕТ ВЕНУС ТРЕЖР ПИНК 3ЦТС", 3.0),
])
def test_refill_counts(raw, value):
    size = parse_size(raw)
    assert (size.value if size else None) == value
    if size:
        assert (size.unit, size.unit_type, size.package_count) == ("count", "count", None)


# pharmacy pack counts (Zegin); a printed weight or volume still wins
@pytest.mark.parametrize("raw, value, unit", [
    ("AUFIMIL EPB x 30tbl. (blister 3x10)", 30.0, "count"),
    ("ATENSA DIREKT 28mg x 10 kesicki", 10.0, "count"),
    ("ARTHROKOM cps.x30 (TARA)", 30.0, "count"),
    ("ALOE ROYAL amp X 20 (MARNY)", 20.0, "count"),
    ("BEDOXIN 20 mg 20 tableti (blister 2 h", 20.0, "count"),
    ("DIAVRON 600 x 30tbl.", 30.0, "count"),
    ("BRUFEN 400 mg 30 film obl.tbl", 30.0, "count"),
    ("CANESTEN 3 200 mg 3 tableti", 3.0, "count"),
    ("BISOLVON 4 mg/5 ml sirup 200ml", 200.0, "ml"),
    ("ФИНИШ КВАНТУМ 30 ТАБЛЕТИ 540Г", 540.0, "g"),
    ("ТАБЛЕТИ ЗА МАШИНА ФИНИШ 40 ТАБЛЕТИ", 40.0, "count"),
    ("ЧИНИЈА ЕВЕ 10175 ТАБЛА 9050 ХОМАКС", None, None),
])
def test_dose_form_counts(raw, value, unit):
    size = parse_size(raw)
    assert ((size.value, size.unit, size.package_count) if size else (None, None, None)) == (value, unit, None)


# a count printed last with no unit, and dm's "ПАРЧИЊА" (2026-10-30); a
# printed weight still wins
@pytest.mark.parametrize("raw, value, unit", [
    ("ЕБЕЛИН СТЕГАЧИ ЗА КОСА ЦРНИ 9 ПАРЧИЊА", 9.0, "count"),
    ("БЕБИЛОВЕ ПЕЛЕНИ ГОЛЕМИНА 7 16-КГ 30 ПАРЧИЊА", 30.0, "count"),  # read 1 kg
    ("ГУМИ ЗА ЏВАКАЊЕ ОРБИТ ФРЕШ МИНТ ШИШЕ 46 ПАРЧИЊА (64ГР)", 64.0, "g"),
    ("ТОРТИЉА 6 ПАРЧИЊА 390 ГР", 390.0, "g"),
    ("АЛКАЛОИД ПЛАНИНСКИ ЧАЈ ФИЛТЕР 20 КЕСИ", 20.0, "count"),
    ("UTIEMANOZ DIREKT prasok x 10 kesi", 10.0, "count"),
    ("CRANBERY CONCETRATE cps.100 x 700", 100.0, "count"),  # 100 capsules of 700 mg
    ("VITAMIN K-2 MK-7 cps.60 x 100 mg", 60.0, "count"),   # read 7
    ("DEFRINOL film obl.tbl. 30/200mg 20 tbl", 20.0, "count"),
    ("BIOASTIN cps.4 mg x 60 (TRIM)", 60.0, "count"),  # 4 mg is a dose
    ("PARACETAMOL ALKALOID 120 mg/5 ml", None, None),  # a dose ratio
    ("MEDICUBE ZERO PORE pads x 70", 70.0, "count"),
    ("ZAVOJ KALIKO FY1104 (8cmx5m) x 12", 12.0, "count"),
    ("КОЛГЕЈТ ЧЕТКА ЗА ЗАБИ ЦРНА 360* Х2", 2.0, "count"),
    ("LIBRESSE CLASSIC DEO sek.vl./50", 50.0, "count"),
    ("MOLFIX 4 (7-14kg.) MAXI/80 GIGA", 80.0, "count"),
    ("NITRILNI RAKAVICI BEZ TALK - M/100", 100.0, "count"),
    ("MEDICUBE AGE-R BOOSTER X2 PINK", None, None),  # a product name, not a count
    ("КЕСА ХАРТИЕНА ЗА ПОДАРОК 40х50", None, None),  # dimensions
    ("DREAMIES GRICKI ZA MAЧKI SO PILEШKO 6*60", None, None),  # 6 x 60 g, unit not printed
    ("ЗДЕЛА ЛУМИНАРК ЛОТУСИА 25ЦМ Х1396", None, None),  # codes
    ("ЕЛ, ЦЕДАЛКА БХ/9717 САХАРА", None, None),
    ("ОСРАМ ЛЕД СИЈАЛИЦА 6В/865", None, None),  # 6 W, 865 = colour code
    ("ПАЛАДИН ЕДАМЕР КАШКАВАЛ 40%-РЕФУС", 1000.0, "g"),  # loose, still 1 kg
])
def test_trailing_and_piece_counts(raw, value, unit):
    size = parse_size(raw)
    assert ((size.value, size.unit) if size else (None, None)) == (value, unit)


def test_dosage_alone_is_not_a_size():
    assert parse_size("CANESTEN 1 500 mg") is None


def test_count_size_is_not_a_multipack():
    size = parse_size("ВЛАЖНИ 72/1")
    assert (size.value, size.unit, size.unit_type) == (72.0, "count", "count")
    assert size.package_count is None


def test_no_size():
    assert parse_size("ХЛЕБ БЕЛ") is None
    assert parse_size("ПЕЛЕНИ 4+2") is None  # pack words without a size: nothing to multiply


@pytest.mark.parametrize("raw", [
    "ЛУБЕНИЦА",               # no unit: may be sold by the piece, stays unknown
    "МАГДОНОС ВРСКА",
    "КГМ ПЛОЧКИ",             # КГ inside a word
    "PAPUЧI DETSKI KG-6 09/24",          # a code, not a unit
    "ДЕТСКА КАПА КГ - 03",
    "ПЕЛЕНИ ВИОЛЕТА ДК ЕРДРАЈ 16+кг ВЛ.МАРАМ.",  # a diaper weight class
    "КОМПЛЕТ 2 ЛИТИЈУМСКИ",   # ЛИТ inside a word
    "KOMPAKT PRAV",          # KOM inside a word
    # new KAM listings, 2026-10-12
    "КНИГА ДЕТСКА 7-12Г",     # ages 7-12, read as 12 g
    "ТЕТРАТКА А5 УНИЛАЈН 40Л ЛИНИИ",  # 40 листа (sheets), read as 40 litres
])
def test_no_explicit_unit_has_no_size(raw):
    assert parse_size(raw) is None


@pytest.mark.parametrize("raw, value, unit", [
    # a bonus pack is its total (these read as the bonus part: 250 ml)
    ("ЏОНСОН БЕБИ ШАМПОН КАМИЛИЦА 500+250МЛ ГРАТИС", 750.0, "ml"),
    ("KREJZI BI FRUIT 400+100GR GRATIS", 500.0, "g"),
    ("SET AFRODITA MEN SENZITIV 250+120+20ML", 390.0, "ml"),
    ("ДЕСТИЛИРАНА ВОДА 5+1Л", 6000.0, "ml"),
    ("TOALETNA HARTIJA EKONOMIK 2 SL 8+2 KOM", 10.0, "count"),
])
def test_bonus_pack_is_its_total(raw, value, unit):
    size = parse_size(raw)
    assert (size.value, size.unit, size.package_count) == (value, unit, None)


@pytest.mark.parametrize("raw, value, count", [
    # an age or SPF mark is not a pack: "65+ 50МЛ" read as a pack of 115
    ("НИВЕА ДНЕВНА КРЕМА ПРОТИВ БРЧКИ 65+ 50 МЛ.", 50.0, None),
    ("KAROTEN KREMA ZA LICE SPF50+ 50ML SENZIT", 50.0, None),
    ("ЛАКАЛУТ ТИНС 8+ 50МЛ", 50.0, None),
    ("КАРОТЕН КРЕМА ЗА ЛИЦЕ ФЛУИД МАТ Ф50+50МЛ", 50.0, None),   # SPF50+, no space
    # ...but a promo pack still is
    ("ВИТАМИНКА ЦИМЕТ СЕТ 4 + 1 ГРАТИС 25 ГР", 5.0, 5),     # 5 x 5 g sachets (sachet total rule)
    ("ВИРШЛИ ПЕРУТНИНА 250Г 1+ 1 ГРАТИС", 250.0, 2),
])
def test_plus_marks_and_promo_packs(raw, value, count):
    size = parse_size(raw)
    assert (size.value, size.package_count) == (value, count)


@pytest.mark.parametrize("raw, value, unit", [
    # dm.mk's OCR reads 0 as О and 3 as З right before the unit (2026-10-21)
    ("САЈОС ШАМПОН КЕРАТИН ПЕРФЕКШН 44ОМЛ", 440.0, "ml"),
    ("ЗИАЈА ЛОСИОН ТЕЛО ПУТЕР И ПОРТОКАЛ 40оМЛ", 400.0, "ml"),
    ("БЈУТИ ОФ ЏОСЕОН ГЛОУ СЕРУМ ПРОПОЛИС ЗОМЛ", 30.0, "ml"),
    ("БАЛЕА ЛАК ЗА КОСА ПРИТИ ПИЧ з00МЛ", 300.0, "ml"),
    ("СПИН ЗА САДОВИ КАМИЛИЦА 8оомл", 800.0, "ml"),
])
def test_ocr_letters_in_a_size(raw, value, unit):
    size = parse_size(raw)
    assert (size.value, size.unit) == (value, unit)


@pytest.mark.parametrize("raw", [
    "ЕДП ВОМАН ООМЛ",              # would start with 0: unreadable, no size
    "ПРОЗО ГЕЛ",                    # no unit after it
])
def test_ocr_fix_leaves_other_text(raw):
    assert parse_size(raw) is None


# 2026-11-05: 145 rows claimed over 100 l. Article codes ending in Л/L, and
# litres written for ml or lamps on goods that can't hold that much
@pytest.mark.parametrize("raw, value, unit", [
    ("НОЖИЦИ СА103Л-2 ПВЦ", None, None),
    ("АПАРАТ ЗА ПОТШИШУВАЊЕ РОСБЕРГ Р51810Л 10 В", None, None),
    ("ПОЛИЦА 29.1Х23.5Х80 ЦМ ЦЊ302480Л", None, None),
    ("GUMA DM-3405 L-326 KOLOR 9041", None, None),
    ("КУТИЈА ЗА ЛУК Л-248 Л-394  0744 БУРДЕМ", None, None),
    ("СЕРВИС ЗА КАФЕ СК-160Л-НБ 9492 9491 9493", None, None),
    ("УКРАСНА КОРПА БИЗОТО 381001 Л", None, None),
    ("СИЈАЛИЧКИ 200Л. ЛЕД БЕЛИ  РОНА Т.", None, None),
    ("ДОВЕ ГЕЛ ЗА ТУШИРАЊЕ ГЛОУИНГ ГЕЛ 400Л", None, None),
    ("ХУЛАХОПКИ ГОЛДЕН ЛЕЈДИ ПИУМА 134Л ЛЛ", None, None),
    ("ПАНДА Т.ХАРТИЈА 3СЛ 8+2 140Л БЕЛА", None, None),  # sheets
    ("ШТИПКИ ЗА КОСА 4/1 СА21010Л", 4.0, "count"),
    ("ЛУКС ЗАКАЧАЛКА ЛЕО 3/1 L-00901", 3.0, "count"),
    ("BRISAЧI PERFEKS 1/1 3sl 150L", 1.0, "count"),
    # real: bags, boxes and freezers over 100 l, and litres glued to a model code
    ("ВРЕЌИ ЗА ЃУБРЕ 250Л 90Х125", 250000.0, "ml"),
    ("KESE ZA \\UBRE 120L GIGA 10/1", 10.0, "count"),  # a bag pack is counted (2026-11-12)
    ("КУТИЈА ЗА СКЛАДИРАЊЕ 280Л 118*45*56ЦМ", 280000.0, "ml"),
    ("ГОРЕЊЕ ЗАМРЗНУВАЧ 142 Л + ПОДАРОК ПРАВОСМУКАЛКА", 142000.0, "ml"),
    ("САКСИЈА ЗА ЦВЕЌЕ ПВЦ 15.3л-345 89678", 15300.0, "ml"),
    ("КОФА +ЦЕДАЛКА 15Л-7004", 15000.0, "ml"),
    ("ЧAJNIK SET ЧELIЧEN 0.65L-1.1L", 650.0, "ml"),
])
def test_litre_codes_and_implausible_volumes(raw, value, unit):
    size = parse_size(raw)
    assert (size.value if size else None, size.unit if size else None) == (value, unit)


# 2026-11-07: in-scope rows with no size. A bottle/can size with no unit is
# litres (only the usual sizes); Zurmarket's bare "КГР." is per kg; dm's OCR
# "ЌЕСИЧКИ" is кесички; "КАПСУЛИ 1/16" is 16 capsules. A bare "250" (g or
# ml?) and a unitless multipack stay unread.
@pytest.mark.parametrize("raw, value, unit, count", [
    ("АЛЕКСАНДРИЈА 0.75 ЦРВЕНА", 750.0, "ml", None),
    ("КОКА КОЛА ЛИМЕНКА 0.33", 330.0, "ml", None),
    ("БРАВО ВИШНА ЛИМЕНКА 0.25", 250.0, "ml", None),
    ("БОВИН РАЈНСКИ РИЗЛИНГ 0.75", 750.0, "ml", None),
    ("СКОПСКО ПИВО РАДЛЕР 0.5 ЛИМЕНКА", 500.0, "ml", None),
    ("ЛЕДЕН ЧАЈ ФЈУЗ 0.5 ШИШЕ ПВЦ", 500.0, "ml", None),
    ("СПРАЈТ 6Х 0.33 5+1 ПОДАРОК", 330.0, "ml", 6),
    ("КАШКАВАЛ ЛИВАДА 45% КГР.", 1000.0, "g", None),
    ("ГУД НАТУРЕ ЧАЈ МАГДОНОС 20 ЌЕСИЧКИ", 20.0, "count", None),
    ("КАФЕ ЛАВАЗА ПАСИОН КАПСУЛИ 1/16", 16.0, "count", None),
    ("РОЈАЛ БРЕНД ВАП 37.5%АЛ 0.7Л22 + 2 ЧАШИ", 700.0, "ml", None),  # two free glasses, not 24 bottles
    ("ОКТОПОД 4+ КГ", 1000.0, "g", None),  # a size class, still sold by the kg
    ("ЧАЈНА КОБАСИЦА ГАВРИЛОВИЧ МАКСИ РЕФУС / КГ", 1000.0, "g", None),
])
def test_unitless_bottle_sizes_and_count_forms(raw, value, unit, count):
    size = parse_size(raw)
    assert (size.value, size.unit, size.package_count) == (value, unit, count)


@pytest.mark.parametrize("raw", [
    "VITALIA STEVIA ZA GOTVENJE 250",  # g or ml: not guessed
    "KUTIJA ZA HRANA 0.8 903",
    "TAVA 20.5*16.5SM",
    "ПИВО 6X0.5",
    "ЧЕТКА ЗА ФАРБАЊЕ СР153 1.5“",  # inches
    "ПОДВОДНИК ЗА КУЧЕ 1.5 М ЈАЖЕ",  # metres
    "МЛЕКО АЛПСКО БЕЗ ЛАКТОЗА 1.5ММ",  # 1.5% fat (млечна маст)
    "ЗИН СПЕАРМИНТ 1.5МГ",  # nicotine
    "ВАРТА БАТЕРИИ ЛЛ 1,5В ААА",  # volts
    "УКРАСНА ХАРТИКА ДИЗНИ 2 Х 0,7МЕТ",  # metres
    "KAШKAVAL MEШAN EKO ШAR 0.5 VAKUM",  # 0.5 kg, not 0.5 l
    "ХРА.ЗА КУЧЕ ПЕДИ. ВИТАЛ ЈУНИОР СУВО 0.5",
    "RINOBACT 1 mg/ml +0,5 mg/ml , sprej",  # a dose
    "OCILA ZA CITANJE SO DIOPTER -0.75",  # a dioptre
    "ПЕТ-ТРАНСПОРТЕР ЗА МИЛЕНИЦИ-НОМАД 1 2397",
    "НУК ФЦ+ ЦУЦЛА ЗА ШИШЕ 1/М СИЛИКОН",
])
def test_ambiguous_numbers_stay_unread(raw):
    assert parse_size(raw) is None


# 2026-11-07: diapers sell by the piece; the weight class ("4-9кг") and the
# size number ("МАКСИ 4") are never the size. 84 rows had the weight class
# stored as grams.
@pytest.mark.parametrize("raw, value, count", [
    ("ПЕЛЕНИ БЕЈБИЛИНО СЕНЗИТИВ БР.3 4-9кг/56", 56.0, None),
    ("ПЕЛЕНИ БЕКУТАН МАКСИ 4 90п 7-18кг", 90.0, None),
    ("ПЕЛЕНИ ВИОЛЕТА ДК ЕР ДРАЈ 4+ 56/1(9-20КГ)", 56.0, None),
    ("ПЕЛЕНИ ПАМПЕРС АБ ГП 6-56пар", 56.0, None),
    ("ПЕЛЕНИ ПУФИС СЕНЗИТИВ ЈУНИОР (5) 11-18КГ 48", 48.0, None),
    ("BECUTAN 3 / 56 MIDI 4-9 kg (2x56)", 56.0, 2),
    ("PELENI BEKUTAN MINI 2 3-6KG 20/1", 20.0, None),
    ("BECUTAN 6 SET (2x32) JUNIOR 16+ kg", 32.0, 2),
    ("БЕБИЛОВЕ ПЕЛЕНИ ГОЛЕМИНА 7 16-КГ 30 ПАРЧИЊА", 30.0, None),
])
def test_diapers_are_counted_not_weighed(raw, value, count):
    size = parse_size(raw)
    assert (size.value, size.unit, size.package_count) == (value, "count", count)


def test_diapers_without_a_count_have_no_size():
    assert parse_size("ПЕЛЕНИ ПЈУР 3 МИДИ 4-10кг") is None


@pytest.mark.parametrize("raw, value, unit, count", [
    ("БЕКУТАН ЧАЈ ДОБРА НОЌ 20 ПАРЧИЊА“5Г", 5.0, "g", None),  # a diaper brand's tea
    ("БЕКУТАН ДЕТСКИ САПУН 90г", 90.0, "g", None),
    ("ПЕЛЕНИ МАКСИ МАКПЕЛ 3 95КГ 15ПАР", 15.0, "count", None),
])
def test_diaper_brands_other_products(raw, value, unit, count):
    size = parse_size(raw)
    assert (size.value, size.unit, size.package_count) == (value, unit, count)


# 2026-11-12, found building the hand-labelled reference set
# (tests/fixtures/reference_silver.json, reference_gold.json). Marked
# Gold merged Pampers 7 x42 with 4 x52 because neither had a size.


@pytest.mark.parametrize("raw, value, unit, count", [
    # a diaper count in brackets at the end (Zito, Viola, Eurofarm)
    pytest.param("ПЕЛЕНИ ПАМПЕРС ПРЕМИУМ ВП 4 МАКСИ (52)", 52.0, "count", None),
    pytest.param("ПЕЛЕНИ ПАМПЕРС ПРЕМИУМ ВП 2 МИНИ(46)", 46.0, "count", None),
    pytest.param("ПЕЛЕНИ ПАМПЕРС ПЕНТС ГП 6(48)", 48.0, "count", None),
    pytest.param("PAMPERS AB peleni 7(52)", 52.0, "count", None),
    # diapers named by brand and line only, no "ПЕЛЕНИ" (Zegin, Viola, Eurofarm)
    pytest.param("PAMPERS PREMIUM MB 7 (64)", 64.0, "count", None),
    pytest.param("Pampers AB MB junior 5 (110)", 110.0, "count", None),
    pytest.param("PAM.5/88 PREMIUM JUNIOR MEGA PACK", 88.0, "count", None),
    pytest.param("PAMPERS PREMIUM pel VP 7/32", 32.0, "count", None),
    pytest.param("GRATIS PAMPERS PREMIUM VP 3 / 60", 60.0, "count", None),
    pytest.param("PUFIES SENSITIVE SET 6/42 (13+kg)", 42.0, "count", None),
    pytest.param("VIOLETA 6/44 (16+kg) PREM.AIRDRY", 44.0, "count", None),
    pytest.param("PUFIES DIAPERS SENSITIVE 4/54 (9-", 54.0, "count", None),
    # wipes: packs x sheets, no unit
    pytest.param("ПАМПЕРС ВЛАЖНИ МАРАМИЦИ СЕНЗИТИВ 3Х80", 80.0, "count", 3),
    pytest.param("ВЛАЖНИ МАРАМЧИЊА ПАМПЕРС ВОТЕР 3Х60", 60.0, "count", 3),
    # an olive grade (pieces per kg) beside КГ: sold by the kg (already read right;
    # silver rows built before that still hold 100000 g)
    ("МАСЛИНКИ КИСИ ЦРНИ 91-100 КГ", 1000.0, "g", None),
    ("ПРИНЦИП МАСЛИНКИ СУПЕР МАМУТ 91-100 КГ", 1000.0, "g", None),
    # a comma as the thousands separator on grams/ml, like "1.750МЛ"
    pytest.param("ЈОГУРТ ЗБРЕГОВ 2,8% 1,750Г", 1750.0, "g", None),
    # Montenegro's "1/50" with stock codes after it: 50 pieces
    pytest.param("ХАРТИЈА ЗА ПЕЧЕЊЕ 1/50  95070 95069", 50.0, "count", None),
    pytest.param("ЧАШИ КАРТОН 1/10 42774", 10.0, "count", None),
    ("ВИЛУШКИ ПВЦ 1/10 006645", 10.0, "count", None),  # unread until 2026-11-12: 10 forks
    pytest.param("ШТИПКИ КРОКОДИЛ 1/24 ЕМО 2011", 24.0, "count", None),
    pytest.param("ЧЕПКАЛКИ ЗА ЗАБИ ХЕНД 1/200", 200.0, "count", None),
    pytest.param("ПАРЕКС ТРЕНС СУНЃЕР КОЛОР 1/10 2107974", 10.0, "count", None),
    # already right, must stay so
    ("ПАМПЕРС ВЛАЖНИ МАРАМИЦИ ФРЕШ КЛИН 52/1", 52.0, "count", None),
    ("СЕТ КОКА КОЛА 330мл 6/1 МУЛТИПАК", 330.0, "ml", 6),
    ("СОК 1,5Л", 1500.0, "ml", None),
])
def test_reference_set_sizes(raw, value, unit, count):
    size = parse_size(raw)
    assert size and (size.value, size.unit, size.package_count) == (value, unit, count)


@pytest.mark.parametrize("raw", [
    pytest.param("NAD KOLENKA ERSA-510/1 (5)"),   # a hosiery model code, not 510 pieces
    pytest.param("HULAHOPKI ERSA-508/1 (6)"),
    "ФЛОРМАР КИС МИ МОР КАРМИН (021)",   # a shade number in brackets
    "ФЛОРМАР ФУЛ КОЛОР ЛАК ЗА НОКТИ (78)",
    "ТОРТА ОПЕРА 1/2 ЗАФИР",             # half a cake
])
def test_reference_set_stay_unread(raw):
    assert parse_size(raw) is None


@pytest.mark.parametrize("raw, value", [
    ("ВИОЛЕТА ТОАЛЕТНА ХАРТИЈА СТАНДАРД 3СЛ.12/1", 12.0),   # a count glued to a word still counts
    ("KAPSULI ZA ALIШTA VIOLETA14/1 KOLOR", 14.0),
    ("ЧАРШАВ ЗА МАСА12/1 ЕДНА УПОТР.96Х100СМ.", 12.0),
])
def test_glued_pack_counts(raw, value):
    size = parse_size(raw)
    assert (size.value, size.unit) == (value, "count")


@pytest.mark.parametrize("raw", [
    "ПИТА ВРТЕНА СО СИРЕЊЕ 1/4",                 # a quarter of a pie
    "БУРЕК СО МЕСО АЛГОМАК 1/4 (ЗА ПРИЕМ)",
    "ПРОДОЛЖЕН КАБЕЛ СО БИТ 1/4 Т15 ТМП 9823",   # a 1/4" bit
])
def test_fractions_are_not_counts(raw):
    assert parse_size(raw) is None


def test_comma_after_spf_is_not_thousands():
    assert parse_size("КАРОТЕН МАСЛО Ф20,150МЛ").value != 20150.0


@pytest.mark.parametrize("raw, value, count", [
    ("РЕГИНА НОВОГОДИШНИ САЛВЕТИ 3СЛ, 33*33 -20/1", 20.0, None),
    ("РЕГИНА МЕСЕ ДЕТСКИ САЛФЕТИ 1СЛ,45/1", 45.0, None),
    ("PAMPERS ACTIVE GP 4 X 76", 76.0, None),          # size 4, 76 diapers
    ("RISPET XL 54/1 20*22SM VLAЖNI MARAMICI", 54.0, None),  # 20x22 cm sheets
])
def test_counts_beside_other_numbers(raw, value, count):
    size = parse_size(raw)
    assert (size.value, size.unit, size.package_count) == (value, "count", count)


@pytest.mark.parametrize("raw, value, count", [
    ("БЕБИЛОВЕ ПЕЛЕНИ ЏАМБО ПАК ГОЛЕМИНА 6 ХХЛ 2Х32 ПАРЧИЊА", 32.0, 2),   # two packs
    ("СЕТ КАН БЕБЕ ПЕЛЕНИ 5 2Х60/1 + ЈОРГАНЧЕ", 60.0, 2),
    ("PAMPERS PANTS GP 8 x38", 38.0, None),                             # size 8
    ("VIOLETA peleni maxi br.4 x92", 92.0, None),
    ("ЕКОНОМИЧНО ПАКУВАЊЕ ЈАЈЦА М-30/1", 30.0, None),
    ("ВЛАЖНИ МАРАМ.ЗА МИЛЕНИЦИ-40/1 УНИВЕРЗАЛ.", 40.0, None),
])
def test_diaper_packs_and_hyphen_counts(raw, value, count):
    size = parse_size(raw)
    assert (size.value, size.unit, size.package_count) == (value, "count", count)


@pytest.mark.parametrize("raw", [
    "ГАЈБА 1/20 (ПРАЗНА) 6020",              # one crate (carton quantity)
    "ПЕПЕЉАРА 60055 ЦРНА 1/24 10037",
    "ТАБАКЕРА ХРОМ 1/12 806020",
    "СЛАДОЛЕД ФУДБАЛ ТОПЧЕ 2014 1/20",
    "ПАЛМИНО МАСЛО 1/20 ЛИМЕНКА",            # a 20 l can
    "ЧЕТКА ЖОЛТА СО ПЛАСТ Р 1/25мм ЕТ 6169",  # a 25 mm brush
    "ФУТЕР САМОСТЕЗЕН 1/4 0.3-6.5ММ 10338",   # a 1/4" chuck
])
def test_one_of_n_that_is_not_a_count(raw):
    size = parse_size(raw)
    assert size is None or size.unit != "count"


@pytest.mark.parametrize("raw, expected", [
    # 2026-11-12: the count first, then the packs (Ramstore, Zegin, Eurofarm, dm)
    ("БЕКУТАН ВЛАЖНИ МАРАМЧИЊА АКВА 48/1*3", (48.0, "count", 3)),
    ("BECUTAN vl.maramcinja 48/1x3 (KALV)", (48.0, "count", 3)),
    ("БЕКУТАН марамици бадем 48х3", (48.0, "count", 3)),
    ("ВЕТ ХЕНКИС ВЛАЖНИ МАРАМИЦИ ЛИМОН 15*4", (15.0, "count", 4)),
    ("СЕТ ВЛАЖНИ МАРАМЧИЊА БЕКУТАН АКВА 72/1 x3", (72.0, "count", 3)),
    # duo / trio packs: Ramstore prints the same product "2Х56/1"
    ("ВИОЛЕТА ВЛ.МАРАМИЦИ БАДЕМ 56/1 ДУО ПАК", (56.0, "count", 2)),
    ("ВИОЛЕТА ВЛАЖНИ МАРАМИЦИ БАДЕМ ДУО 56/1", (56.0, "count", 2)),
    ("VIOLETA WATERCARE MARAMICI 56/1 triopack", (56.0, "count", 3)),
    ("БЕКУТАН ВЛАЖНИ МАРАМЧИЊА ВОДА 72/1 1/3", (72.0, "count", 3)),
    ("БЕКУТАН ВЛ.МАРАМИЦИ АКВА 72/1 СЕТ 3/1", (72.0, "count", 3)),
    ("ВИОЛЕТА СОФТ ВЛ.МАРАМИЦИ 72/1 2+1 ГРАТИС", (72.0, "count", 3)),
    ("СЕТ ВЛАЖНИ МАРАМ ВИОЛЕТА 72/1 2+1КОЗ.М", (72.0, "count", 3)),
    ("VIOLETA HIGI (SET x 3 vl.mar.) /72", (72.0, "count", 3)),
    ("ПАМПЕРС ВЛАЖНИ МАРАМИЦИ 99% 2+1 /180 ПАРЧИЊА", (180.0, "count", None)),
    ("VLAЖNI MARAMICI  VIOLETA badem 56/1", (56.0, "count", None)),
])
def test_wipes_packs_count_first_and_duo(raw, expected):
    p = parse_size(raw)
    assert (p.value, p.unit, p.package_count) == expected


@pytest.mark.parametrize("raw", [
    # a count range states no one count (Eurofarm's same box says 110)
    "PAM.5/111-112 JUNIOR AB MEGA BOX",
    "PAM.6 / 48-50 PANTS XL-GP (*ST1)",
    # wipes as a gift on another product
    "ЛЕНТИ ЗА НАДУСНИЦИ 10*2 +2 МАРАМИЦИ",
    # 1/N is a cut of a cheese wheel, a 3-in-1 cable (an olive tub is 1 kg: test_olive_calibres)
    "ПАРМЕЗАН РЕЏИАНО 1/8",
    "GRANA PADANO 1/8 VIRXILIO",
    "СИРЕЊЕ БРАНЗИ ЗАНЕТИ 1/4",
    "КАБЕЛ УСБ 1/3 СА/868",
    "УСБ КАБЕЛ ЛДНИО 1/3 ТИП Ц АНДРОИД 156368",
])
def test_no_single_count(raw):
    assert parse_size(raw) is None


@pytest.mark.parametrize("raw, expected", [
    # 2026-11-12, user decision: bread, tortillas, pita, taco shells and tea
    # print the pack's total beside N/1
    ("ТОРТИЉА ЕЛ ГРИТО ПЧЕНИЧНА КЛАСИК 6/1 360ГР", (60.0, "g", 6)),
    ("ЧАЈ ФРАНК КАМИЛИЦА 20/1 20Г", (1.0, "g", 20)),
    ("TOST TEMEN 8/1 500 GR", (62.5, "g", 8)),
    ("ЈАУС МЕГА БУРГЕР 4/1 ЛЕПЧИЊА 300ГР", (75.0, "g", 4)),
    # ...other grams with N >= 12 is a carton quantity on one item
    ("ШПАГЕТИ ДАНУБИУС ДУРУМ 500ГР 24/1", (500.0, "g", None)),
    ("КОЛБАС ЗЛАТИБОРАЦ ГОВЕДСКИ ЛУТ 100Г 15/1", (100.0, "g", None)),
    ("ЧАЈНА ЗЛАТИБОРАЦ 100ГР 15/1", (100.0, "g", None)),
    # but a box of capsules is a box of N
    ("КАПСУЛИ САВЕКС 19гр 18/1 КОЛОР", (19.0, "g", 18)),
    ("ДОЛЧЕ ГУСТО ФЛЕТ ВАЈТ 16/1 16ГР.", (16.0, "g", 16)),
    # per piece: liquids, sachets, cans, an N x W form, small N
    ("СЕТ ФАНТА ОРАНЖ 330мл 6/1 МУЛТИПАК", (330.0, "ml", 6)),
    ("ВИНОБРАН 10 гр 5/1", (10.0, "g", 5)),
    ("ЧАЈ НАНЕ СЕТ ФИЛТЕР 20Х1.5Г 2/1", (1.5, "g", 20)),
])
def test_weight_beside_pack_count(raw, expected):
    p = parse_size(raw)
    assert (p.value, p.unit, p.package_count) == expected


@pytest.mark.parametrize("raw, expected", [
    # the 1 of N/1 is not a size before Г or ПАР
    ("САЛВЕТИ ТИСЈУ 33ЦМ 20/1 Г.Г.КРЕМ 201235", (20.0, "count", None)),
    ("РАКАВИЦИ ЛАТЕКС ЛОГЕКС 0702В03 100/1 Г", (100.0, "count", None)),
    ("АРИЕЛ КАПСУЛИ КОЛОР 76/1 ПАР", (76.0, "count", None)),
    # ...but a litre or kg after it is ("5 x 1 l" of vinegar)
    ("КОРО КИС ОЦЕТ 9% 5/1 Л", (1000.0, "ml", 5)),
    ("БАТАК БИБО КРАТОК СМРЗНАТ 1/1КГ", (1000.0, "g", None)),
    # L on eggs is the size class
    ("ЈАЈЦА ФРЕШ ФАРМ 10/1 Л", (10.0, "count", None)),
    ("JAJCA VEZEШARI 10/1 L", (10.0, "count", None)),
])
def test_one_of_pack_count_is_not_a_size(raw, expected):
    p = parse_size(raw)
    assert (p.value, p.unit, p.package_count) == expected


@pytest.mark.parametrize("raw, expected", [
    ("БРЕНДИ МЕТАКСА 5* 700МЛ", (700.0, "ml", None)),        # star rating
    ("ИПЕК ШАМПОН КОЛОР 2/1 600МЛ", (600.0, "ml", None)),     # 2-in-1
    ("EUCERIN 63997 Micelarna voda 3/1 200ml", (200.0, "ml", None)),
    ("IGLA 22G (1 1/2'') x 0,70x40mm /100", (100.0, "count", None)),  # gauge
    ("I.V. KANILA 18G, (with wings) /50", (50.0, "count", None)),
    ("ЏЕК ДАНИЕЛС 0,5Л Х 2 ТВИН БОКС", (500.0, "ml", 2)),     # pack after the size
    ("ПАЛОМИТАС ПУКАНКИ ЗА МИКРОБРА. СОЛЕНИ 100ГР*3", (100.0, "g", 3)),
    ("ЖИТО ЛУКС ЗЕМИЧКИ ЗА БУРГЕР 4/1 320Г", (80.0, "g", 4)),  # buns print the total
    ("УНИ ЛУКС ЛАЈБИЦИ 6/1 300Г", (50.0, "g", 6)),
])
def test_not_sizes_and_pack_after(raw, expected):
    p = parse_size(raw)
    assert (p.value, p.unit, p.package_count) == expected


def test_pack_after_needs_a_weight_or_volume():
    assert parse_size("ДЕФЕНДИЛ П4Х Д3 капсули x 30").package_count is None


@pytest.mark.parametrize("raw, expected", [
    # a diaper brand beside a weight class is a diaper, counted (read 1000 g)
    ("PAM.1 NEW BORN PREM.2-5 kg /50", (50.0, "count", None)),
    ("PAM.2 PREM.3-6 kg / 23 SMP (*ST2)", (23.0, "count", None)),
    # a spirit's age is not grams
    ("ХАЈЛАНД ПАРК 15Г ВИСКИ 0.7Л", (700.0, "ml", None)),
    ("ВИСКИ ЏОНИ ВОКЕР БЛЕК ЛЕЈБЛ 200Г. 0.7Л", (700.0, "ml", None)),
    ("РУМ ХАВАНА КЛУБ АЊЕХО 7Г 0.7Л", (700.0, "ml", None)),
    # hours of protection are not a pack; Spar's "6H0.5L" still is
    ("VICHY DEO CLINICAL CONTROL ROLL-ON 96H 50ML", (50.0, "ml", None)),
    ("PIVO SKOPSKO 6H0.5L LIMENKA 6/1", (500.0, "ml", 6)),
])
def test_diaper_brand_spirit_age_and_hours(raw, expected):
    p = parse_size(raw)
    assert (p.value, p.unit, p.package_count) == expected


@pytest.mark.parametrize("raw, count", [
    # bags are counted (user decision 2026-11-12); litres, kg, cm, microns are the variant
    ("KESE ZA \\UBRE FINO 35L 30/1 CRNI", 30),
    ("KESE ZA \\UBRE 60L GIGA 10/1", 10),
    ("ВРЕЌИ ЗА ОТПАД ВЕРО 10/1 120ЛИТ. 70 Х 110 СМ,", 10),
    ("ВРЕЌИ ЗА ОТПАД ПАКЛАН ПРЕМИУМ 35 ЛИТ.Х 15 ПАР", 15),
    ("КЕСЕ ЗАМРЗНУВАЧ 2кг 1/33 18мик 1424", 33),
    ("KESE ZA ZAMRZNUVAЧ FINO 3L 50/1 25*35.", 50),
    ("KESE ZA \\UBRE SVIRL 70L 8/1 70/8/20", 8),
    ("ФИНО ГРИН ЛАЈФ КЕСИ ЗА ЃУБРЕ КЛАСИК 35Л/15", 15),
    ("ВРЕЌИ ЗА ОТПАД СО ВРВКА 60Л/15К. АЛУФИКС", 15),
    ("ВРЕЌИ ЗА СМЕТ 120Л.10 ПАРЧИЊА", 10),
    ("СВИРЛ ВРЕЌИ ЗА ОТПАД ВРВКА БЕЛА 60 ЛИТ.8", 8),
    ("ВРЕЌИ ЗА ОТПАД 35л. 26парч. ВИ-ГО", 26),
    ("ЛИВРОЛА КЕСИ ЗА ЗАМРЗНУВАЊЕ 3л 30к", 30),
    ("ФОЛИСТАР ВРЕКИ ЗА ОТПАД СО РАЧКИ ВО БОЈА 10Л/40ПЦС", 40),
    ("VRE]I ZA OTPAD ALUFIKS 60L 20pak", 20),
    ("VRE]I ZA OTPAD 53*60SM 30*35L", 30),
    ("КЕСИ ЗА ОТПАДОЦИ 3х15пар", 45),
    ("ВРЕЌИ ЗА ОТПАД ДИМ 50Х60 40Л 10/1 ЕКСТА ЈАКИ", 10),
])
def test_bags_are_counted(raw, count):
    p = parse_size(raw)
    assert (p.value, p.unit, p.package_count) == (float(count), "count", None)


@pytest.mark.parametrize("raw, expected", [
    # no count printed: the volume stays, so gold keeps 35 l and 120 l apart
    ("ВРЕЌИ ЗА СМЕТ 150Л.", (150000.0, "ml", None)),
    # frozen food sold in a bag is not a bag
    ("ПИЛЕШКО ФИЛЕ ЦЕКИН 1кг КЕСЕ ЗАМРЗНАТО", (1000.0, "g", None)),
    ("ХРАНА ЗА МАЧКИ ШЕБА ЛОСОС ВО СОС 85Г КЕСА ПЕГАСУС", (85.0, "g", None)),
])
def test_bags_without_a_count_and_not_bags(raw, expected):
    p = parse_size(raw)
    assert (p.value, p.unit, p.package_count) == expected


@pytest.mark.parametrize("raw, value, unit, pack", [
    # a multipack prints its total (2026-11-12)
    ("МАРС СЛАДОЛЕД БАР МУЛТИПАК 6/1 240 ГР", 40.0, "g", 6),
    ("КОЛАЧИ ХАЛЕЈ ЧОКОЛАДО ПАСТА 240ГР 8/1", 30.0, "g", 8),
    ("SLADOLED SNIKERS 6*41.8gr MULTIPAK", 41.8, "g", 6),
    # read only when nothing else parsed: a lone П is pieces
    ("ВЛОШКИ БОНИ 10п СО МРЕЖА", 10.0, "count", None),
    ("ВИОЛЕТА ВЛАЖНА ТОАЛ.ХАРТИЈА 60П 99% ВОДА", 60.0, "count", None),
    ("ПРОФИСИМО ЧАДОР ТРАНСПАРЕНТЕН 1П", 1.0, "count", None),
    # a cut-off мл at the end, common volumes only
    ("ЕНЕРГ.ПИЈАЛОК МОНСТЕР 500М", 500.0, "ml", None),
    ("ФРОШ ТЕЧНОСТ ЗА ЧИСТЕЊЕ НА СТАКЛЕНИ ПОВРШИНИ 750 М", 750.0, "ml", None),
    # a battery pack
    ("БАТЕРИИ ДУРАЦЕЛ РИЧАРЏ ААА К4 12М", 4.0, "count", None),
])
def test_multipack_totals_and_fallback_sizes(raw, value, unit, pack):
    size = parse_size(raw)
    assert (size.value, size.unit, size.package_count) == (value, unit, pack)


@pytest.mark.parametrize("raw", [
    "ЖИЛЕТЕ ВЕНУС ДИСП ХРДЦ СИМПЛИ 2 П&Г",  # P&G, not pieces
    "ФАСЦИНО ДОКОЛЕНКИ 20 ДЕН ЦРНИ 35/381П",  # sizes 35/38, then 1П
    "НИЛА ТЕЧЕН ДЕТЕРГЕНТ СЕНЗУАЛ БЛЕК 1,89 35П",  # 35 washes
    "ТЕО СТРЕЧ ФОЛИЈА 200М",  # metres
    "КОТА МАШКИ БОКСЕРКИ 1000 М",
    "АПАРАТ ЗА ШЕЌЕРНА ВОЛНА ЦЦМ-500М",  # a model
    "СПОЈКА 1/2 К412 ЗА ЦРЕВО",
])
def test_fallback_sizes_leave_these_alone(raw):
    size = parse_size(raw)
    assert size is None or size.unit != "count" and size.value not in (2, 381, 35, 200, 1000, 500, 412)


# a bonus pack's size is the total, with a unit on both numbers too
# (user decision 2026-11-12); capacities of two containers are not added,
# nor a bigger second part (different things)
@pytest.mark.parametrize("raw, value, unit", [
    ("ПУКАНКИ ЈУМИС КОФА 200ГР+40ГР", 240.0, "g"),
    ("СРЕДСТВО ЕМСАЛ ЗА ДРВЕНИ ПОВРШИНИ 750МЛ+250МЛ", 1000.0, "ml"),
    ("САЛАМА ПЕРУТНИНА ПИЛЕШКА 800Г + 200Г ГРАТИС ВАКУМ", 1000.0, "g"),
    ("ПРОДЕРМ 300 МЛ. + 50 МЛ. ГРАТИС", 350.0, "ml"),
    ("ФАКС ДЕТЕРГЕНТ АКВАМАРИН 6КГ+2КГ ГРАТИС", 8000.0, "g"),
    ("ХАЗЕЛМАН ЧОКО СВИТЗЗ 1кг+200г", 1200.0, "g"),
    ("СЕТ ЧИПС ЧИПСИ 140гр+28гр ЧИЛИ РЕБРАСТ", 168.0, "g"),
    ("ЧИПСИ ЧИПС СОЛЕН РЕБРАСТ 140 Г + 28 Г ПОДАРОК", 168.0, "g"),
    ("СЕТ ПАЛМОЛАЈВ КУПКА 500мл + 500мл ГРАТИС", 1000.0, "ml"),
    ("ЕЛИТ КАФЕ СЕТ 100ГР+200ГР СО ПОДАРОК", 100.0, "g"),
    ("EUCERIN крем за лице spf 50+  50мл", 50.0, "ml"),
    ("САНДЕНС СЕРУМ ЗА ЛИЦЕ ХИДРО ЗФ 50+ 50МЛ", 50.0, "ml"),
    ("БОЈА ЗА КОСА ПАЛЕТЕ ИЦЦ ЛГ5 СВЕТ НОУГАТ 50МЛ.+50МЛ", 50.0, "ml"),
    ("АДА СРЕД. ЗА СТАКЛО 750 + 750МЛ.", 1500.0, "ml"),
    ("НИВЕА НОЌНА КРЕМА ПР.БРЧКИ 55+50МЛ 81282", 50.0, "ml"),
    ("СЕТ БИСКВИТИ БАМБИ ПЛАЗМА 3+1ГР(450ГР)", 450.0, "g"),
    ("ЛА РИВЕ ТАЧ ОФ ВОМЕН СЕТ 90МЛ+100МЛ Ш.Г", 90.0, "ml"),
    ("КУТИЈА ФРИГО ПЛУС 0.9Л+0.5Л 302505 ОРИОН", 900.0, "ml"),
    ("BOKAL ELEKTRIЧEN 1.8L+1.2L K.H47-48", 1800.0, "ml"),
    ("ЏОНИ ВОКЕР БЛЕК ЛАБЕЛ 0.7Л +2ХЏОНИ ВОКЕР 50МЛ", 700.0, "ml"),
])
def test_bonus_pack_is_the_total(raw, value, unit):
    ps = parse_size(raw)
    assert (ps.value, ps.unit) == (value, unit)


def test_bonus_part_is_kept():
    """bonus_value comes from ParsedSize.bonus: the free part of a bonus pack."""
    assert parse_size("ЈУМИС Пуканки Кофа 200гр+40гр").bonus == 40.0
    assert parse_size("АВАКС ОДМАСТУВАЧ 500+250МЛ").bonus == 250.0
    assert parse_size("ЈОГУРТ 1КГ").bonus is None
    assert parse_size("СЕТ Т4 ЏИН ФИНСБУРИ+2БОНБОНИЕРИ 104+100г") is None


# olive calibres (olives per kg) are never sizes; loose olives are 1 kg (user, 2026-11-13)
@pytest.mark.parametrize("raw, value", [
    ("ЛАТРОВАЛИС КАЛАМАТА МАСЛИНКИ 161-180 КГ", 1000),
    ("АЛЕКСАНДРОС ОРГАНСКА МАСЛИНКА КАЛАМАТА 161-180КГ", 1000),   # was 180 kg
    ("МАСЛИНКИ ЦРНИ ПРИРОДНО ФЕРМЕНТИРАНИ 351-380КГ", 1000),
    ("МАСЛИНКИ КАЛАМАТА ЕЛИТА 161-180 РЕФ.", 1000),
    ("MASLINKA BLOND 161-180 7/1 KISI", 1000),                     # was 7 pieces
    ("MASLINKI CRNI 91-100 OLIMP 1/7 KISI", 1000),
    ("МАСЛИНКИ КАЛОГИРОС 101-110 ЗЕЛ.МАМУТ 13", 1000),
    ("МАСЛИНКИ БЛОНД 101-110 111-120", 1000),
    ("ТОП МАСЛИНКА КАЛАМАТА 161-180 500ГФОЛИЈА", 500),
    ("MASLINKI ELENI 2KG141-160 BLEK+BLOND bu", 2000),
    ("МАСЛИНКИ БЛОНД 121-140гр / 550гр", 550),                      # was 140 g
    ("МАСЛИНКИ КАЛАМАТА 400 Г.201-230 ТЕГЛА", 400),
    ("MASLINKI ZELENI 400 GR STAKLO (161-180)", 400),
    ("МАСЛИН ЦРНА БЛАГА КОНФИТ 141-160 2.5 КГ", 2500),
])
def test_olive_calibres(raw, value):
    size = parse_size(raw)
    assert (size.value, size.unit, size.package_count) == (value, "g", None)


def test_olive_dish_is_not_olives():
    assert parse_size("ЗДЕЛА ЗА МАСЛИНКИ 15-60 А-2597") is None


# Ramstore glues "N/1" to the size; kifli and croissants print the pack total (user, 2026-11-13)
@pytest.mark.parametrize("raw, value, pack", [
    ("ЛИЛИ ФУД КИФЛИЧКИ СО ПАРЧИЊА ЧОКОЛАДО 6/1240Г", 40, 6),      # 240 g, not 1240 g
    ("ЦЕРМАТ ЛЕО СЛАДОЛЕД ЧОКОЛАДО МУЛТИПАК 6/1240Г", 40, 6),
    ("М ТАБЛЕТИ ЗА МАШИНА ЗА САДОВИ УЛТРА 33/1627ГР", 627, None),
    ("НУТЕЛА КРОАСАНИ ЗАМРЗНАТИ 4/1 340ГР", 85, 4),                 # 349 den at three chains
    ("КРОАСАН ГОЛД МИНИ 8/1 160ГР", 20, 8),
    ("ЧAШI 6/155ML", 155, None),
    ("ДЕЈЗИ СПРЕЈ ЗА ТЕЛО ЛОУКИ 6/120МЛ", 120, None),
])
def test_glued_pack_and_pack_totals(raw, value, pack):
    size = parse_size(raw)
    assert (size.value, size.package_count) == (value, pack)


# litres typed with "МЛ" on drinks and detergents; real millilitres elsewhere (user, 2026-11-13)
@pytest.mark.parametrize("raw, value", [
    ("ВИНО ЦРВЕНО ГРАН КАБЕРНЕ СОВИЊОН 0.75МЛ", 750),
    ("JOGURT 2.8% 1.45ML VEMILK", 1450),
    ("TEЧEN DETERGENT NILA 0.9ML SENZITIV", 900),
    ("ЛЕМОН СОДА 0.33МЛ ЛИМЕНКА", 330),
    ("CRNOGORSKO ШARDONE 0.75ML PLANTAЖE", 750),
    ("РОСА ГАЗИРАНА 0.75 МЛ.", 750),
    ("ЛЕНОР ОМЕКНУВАЧ ОРХИДЕЈА 1.155МЛ", 1155),        # three decimals: already ml
    ("PIZ BUIN Lip Balm SPF30 4.9ml", 4.9),
    ("LATANOX sol. za oci 2.5ml", 2.5),
    ("БАЛЕА ТЕИНТ ПЕРФЕКШН КОРЕКТОР 4,5МЛ", 4.5),
])
def test_litres_typed_as_ml(raw, value):
    size = parse_size(raw)
    assert (size.value, size.unit) == (value, "ml")


# fish, seafood, cured meat and wheel cheese: a weight range is one piece, sold by the kg (user, 2026-11-13)
@pytest.mark.parametrize("raw, value", [
    ("RIBA OSLIЧ Adrijus 150gr-250gr 1/1", 1000),
    ("RIBA ZAMRZNATA OSLI] 100-200GR ADRIJUS", 1000),
    ("СКУША СМРЗНАТА 200-400гр.", 1000),
    ("ОСЛИЧ АРГЕНТИНСКИ 150-250гр. 1кгр КЕПТАН", 1000),
    ("ПАСТРМКА ЗАМРЗНАТА САЛМОН  250-350 ГР.", 1000),
    ("АМЕРЛАНД ЕДАМ 250-300 ГР. 40%ММ", 1000),
    ("GOVEDSKI PRШUT PREMI 400-700gr. Z.DOLINA", 1000),
    ("КОЛАЧИ ВО ТАЦНА 320гр.-400гр. КАРАМЕЛА", 320),   # not by weight
    ("RIBA SARDINA MIRELA 95/100GR NOVA", 100),        # a slash, not a range
])
def test_piece_weight_ranges(raw, value):
    assert parse_size(raw).value == value


@pytest.mark.parametrize("raw,expected", [
    # baking sachets with N+M: a box total splits into sachets (user 2026-11-13)
    ("ВАНИЛА ДР ЕТКЕР 70гр 6+1ГРАТИС", (10.0, "g", 7)),
    ("ПЕЦИВО ДР ЕТКЕР 84гр 6+1ГРАТИС", (12.0, "g", 7)),
    ("ПЕЦИВО ВИТАМИНКА 4+1 60Г", (12.0, "g", 5)),
    ("ПУДИНГ ВАНИЛА СЕТ 3+1 152 Г.ДР.ЕТКЕР", (38.0, "g", 4)),
    ("ЦИМЕТ ВИТАМИНКА МЕЛЕН 25ГР (4+1)", (5.0, "g", 5)),
    # ...and with N/1
    ("KVASEC 28G DR.ETKER 4/1", (7.0, "g", 4)),
    ("ПУДИНГ ЧОКОЛАДЕН ДР ЕТКЕР 3/1 141Г", (47.0, "g", 3)),
    ("КВАСЕЦ ПОДРАВКА СУВ 35ГР 5/1", (7.0, "g", 5)),
    ("ВИНОБРАН 10г 5/1", (10.0, "g", 5)),
    # one sachet printed: per piece as before
    ("VANILIN ШE]ER 10GR DR.ETKER 6+1 GRATIS", (10.0, "g", 7)),
    ("VANILA 10GR 4+1 GRATIS FANTAZIJA", (10.0, "g", 5)),
    ("СЕТ ПУДИНГ ЕРМАН РОБИ 100Г 2+2 ГРАТИС", (100.0, "g", 4)),
    ("ВАФЛА ЈУ ХУ ПОЛНЕТА СО КРЕМ ОД ВАНИЛА 50ГР 1+1 ГРАТИС", (50.0, "g", 2)),
    # dm types "2*38Г" as "2“38Г"
    ("ДЕНКМИТ МИРИС ЗА ВЦ КАМЕН ЛИМОН 2“38Г", (38.0, "g", 2)),
    ('ДЕНКМИТ ТАБЛЕТИ ЗА ЧИСТЕЊЕ ВЦ ШКОЛКА 16"25Г', (25.0, "g", 16)),
    ("ДЕНКМИТ МИРИС ЗА ВЦ КАМЕН 4*40Г+1 КОРПА", (40.0, "g", 4)),
])
def test_sachet_totals_and_quote_packs(raw, expected):
    r = parse_size(raw)
    assert (r.value, r.unit, r.package_count) == expected


def test_inch_quote_is_not_a_pack():
    assert parse_size('ВЕНТИЛАТОР 16" 9155 9156 3000') is None


@pytest.mark.parametrize("raw", [
    # PEZ refill packs print the total: 6 x 8.5 g (user 2026-11-13)
    "БОНБОНИ ПЕЗ 51гр РЕФИЛ 6/1",
    "ПЕЗ БОНБОНИ 51 ГР.РЕФИЛ 6/1",
    "ПЕЗ БОМБОНИ РЕФИЛ 6/1 ФРУИТ 51Г",
    "ПЕЗ БОНБОНИ СОУР МИКС 51гр.(6х8,5гр)",
])
def test_pez_refill_is_six_sticks(raw):
    r = parse_size(raw)
    assert (r.value, r.unit, r.package_count) == (8.5, "g", 6)


@pytest.mark.parametrize("raw", [
    # brand review 2026-12-21: Spar's shades 04, 07 and 60 had become 4 g, 7 g, 60 g
    "LAK ZA NOKTI 04 GR EKSPERT",
    "LAK ZA NOKTI 07 GR EKSPERT",
    "LAK ZA NOKTI BR.60 GR EKSPERT",
])
def test_shade_number_is_not_grams(raw):
    assert parse_size(raw) is None


def test_real_size_on_shade_goods_stays():
    r = parse_size("ЛАК ЗА НОКТИ 10МЛ")
    assert (r.value, r.unit) == (10.0, "ml")


@pytest.mark.parametrize("raw", [
    # Viola's single pieces out of a box (brand review 2026-12-21): one sachet,
    # ampoule or strip, never the box's 12, 24 or 60
    "TYLOL HOT granuli (x1) /12",
    "PROLIFE Probiotik za zvakanje x24 (x1)",
    "NALGESIN S tabl. 20x275mg (x1lenta)",
    "AMIOKORDIN tabl.(x1 lenta) 60x200mg",
    "EFFECOL 12 kesicki (x1)",
    # 2026-12-22: the word inside the brackets varies, and a pack count before it is the box
    "FEROZOMAL kesi x30 (x1kesa)",
    "KALJACI 100 vo pakovanje (x1) , Kosmos",
    "NEURALGIN tabl. x10 (x1 tabl)",
    "OMEGA 3 caps x60 (x1 caps)",
])
def test_viola_single_piece(raw):
    r = parse_size(raw)
    assert (r.value, r.unit) == (1.0, "count")


@pytest.mark.parametrize("raw, value, unit", [
    # x1 with a unit or a number is not "one piece out of a box"
    ("VITAMIN B12 amp. 1ml x1mg", None, None),
    ("ZAVOJ 5m x10cm (x10)", None, None),
])
def test_x1_that_is_not_a_single_piece(raw, value, unit):
    r = parse_size(raw)
    assert r is None or (r.value, r.unit) != (1.0, "count")


@pytest.mark.parametrize("raw", ["I.V KANILA 16G (ASTR)", "IV KANILA 18 G (FARC)", "KANILA intravenska 24G zolta"])
def test_cannula_gauge_is_not_grams(raw):
    assert parse_size(raw) is None  # was stored as 16, 18 and 24 g (2026-12-28)
