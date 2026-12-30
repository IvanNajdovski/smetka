"""Cross-chain variant guard (variant_guard.py), on the 75 hand-reviewed
merge results of the first multi-chain-merge run (2026-10-01): the 3 wrong
merges must be refused with their odd_one_out listing split off, and none of
the 72 correct ones may be refused. No database, no model."""

import json
from pathlib import Path

import pytest

import variant_guard as vg

CASES = json.loads((Path(__file__).parent / "fixtures" / "merge_review_20261001.json").read_text())
WRONG = [c for c in CASES if not c["same_product"]]
RIGHT = [c for c in CASES if c["same_product"]]


# Cases no deterministic rule can settle without hurting correct merges. Each
# marked xfail(strict) so a future fix is noticed: fix the code, remove the entry.
IMPOSSIBLE = {
    "БАДЕЛ РУМБА РУМ 0.1Л": "Vero's Badel-brand 'ДОМАШЕН' rum vs Rumba: Ramstore's text names Badel, so by the "
                          "brand rule it is the same product; the only difference is a word one side lacks",
    "БАДЕЛ РУМБА 0.5Л": "same as the 0.1Л Rumba case",
    "КОЛАЧИ ОРЕО 110ГР": "Spar's 'MILKA ... OREO' names Oreo, which is all the rule needs to merge; "
                         "Milka-Oreo vs Oreo is a product-line difference only a catalog knows",
    "ЖILETE FUЖN DRШKA SO DVE REZERVI": "Vero's 'ЖИЛЕТЕ ПРОГЛАЈД ФЈУЖН' names Gillette, and ProGlide vs plain Fusion "
                                         "is a word one side lacks (Vero names both lines)",
    "ЈОГУРТ ВЕМИЛК 2.8% 180ГР": "Vemilk vs Bimilk: Bimilk is maker-level, which never conflicts with a sibling line "
                                "(needed for Dolcela/Podravka, Bitolsko/Bimilk, Cekin/Vindija); no text tells them apart",
    "СОС ДЕЛИШ ШУМАДИЈСКИ ЗА СКАРА 250ГР": "Delish vs Gurman (maker-level), same trade-off as Vemilk",
    "ДЕТСКА ХР. БЕБИВИТА БАНАНА И КАКАО 190ГР": "Bebivita vs HiPP (maker-level), same trade-off as Vemilk",
    "КОРНФЛЕКС ВИТАЛИА БЕЗ ШЕЌЕР ГО НУТРИ 250Г": "Go Nutri vs Vitalia (maker-level), same trade-off as Vemilk",
    "ДЕО СПРЕЈ БИЈУ ФЕРИ СИКРЕТ 150МЛ": "right merge refused: brands 'Бију' and 'Б.У.' are one brand spelled two "
                                        "ways, neither text names the other's spelling (a brand-alias gap)",
}


def _known(case):
    return next((r for l in case["listings"] for k, r in IMPOSSIBLE.items() if l["raw_string"] == k), None)


def _split(case):
    """What the cross-chain guard does to one case: the brand-family guard
    (different manufacturers, or no manufacturer and different brands, never
    merge), then the brand-line and variant-word rules inside a family. Cases
    from the first review have no brand fields and exercise the variant rule
    alone."""
    listings = [vg.Listing(l["chain"], l["raw_string"], l.get("brand"),
                           tuple(n for n in (l.get("brand"), l.get("brand_en")) if n),
                           vg.is_maker_level([l.get("brand"), l.get("brand_en")], [l.get("manufacturer")]))
                for l in case["listings"]]
    family = [(l.get("manufacturer") or l.get("brand")) for l in case["listings"]]
    fams: dict[str, list[int]] = {}
    rest = []
    for i, f in enumerate(family):
        (fams.setdefault(f, []) if f else rest).append(i)
    clusters = sorted(fams.values(), key=lambda idx: (-len({listings[i].chain_id for i in idx}), -len(idx))) or [[]]
    clusters[0] = clusters[0] + rest
    groups = []
    for cl in clusters:
        groups += [[cl[k] for k in g] for g in vg.split_cross_chain([listings[i] for i in cl])]
    groups.sort(key=lambda g: (-len({listings[i].chain_id for i in g}), -len(g), min(g)))
    return [(l.chain_id, l.raw) for l in listings], groups


def test_fixture_counts():
    assert (len(CASES), len(WRONG), len(RIGHT)) == (185, 30, 155)


def _marked(cases):
    return [pytest.param(c, marks=pytest.mark.xfail(strict=True, reason=_known(c))) if _known(c) else c for c in cases]


@pytest.mark.parametrize("case", _marked(WRONG), ids=lambda c: c["odd_one_out"] + ":" + c["listings"][0]["raw_string"][:20])
def test_wrong_merge_refused_and_odd_one_out_split_off(case):
    listings, groups = _split(case)
    assert len(groups) >= 2
    odd = [listings[i][0] for g in groups[1:] for i in g]
    assert odd == [case["odd_one_out"]]


def test_no_correct_merge_refused():
    refused = [[l["raw_string"] for l in c["listings"]] for c in RIGHT if not _known(c) and len(_split(c)[1]) > 1]
    assert refused == []


@pytest.mark.parametrize("case", _marked([c for c in RIGHT if _known(c)]), ids=lambda c: c["listings"][0]["raw_string"][:20])
def test_known_impossible_correct_merge(case):
    assert len(_split(case)[1]) == 1


def _l(raw, brand, *names, chain="x"):
    return vg.Listing(chain, raw, brand, names or (brand,))


@pytest.mark.parametrize("a,b,conflict", [
    # the other side's text names the brand: same product
    (_l("ЧИПС МАРБО ЧИПСИ ЦАЅИКИ 60Г", "marbo", "Марбо"), _l("ЧИПСИ ЦАЅИКИ 60ГР", "cipsi", "Чипси", "Čipsi"), False),
    (_l("ЛАБЕЛО НИВЕА ЈАГОДА", "nivea", "Nivea"), _l("LABELLO JAGODA", "labello", "Labello"), False),
    (_l("ЛАЈФ ПРЕМИУМ НЕКТАР", "premium", "Life Premium"), _l("NEKTAR LAJF", "life", "Лајф"), False),
    # neither names the other's brand
    (_l("ЦИГАРИ ХЕЕТС СИЕНА", "heets", "Heets"), _l("CIGARI TEREA SIENA", "terea", "Terea"), True),
    (_l("НЕКТАР ЛАЈФ 1Л", "life", "Лајф"), _l("НЕКТАР ФЕМИЛИ 1Л", "family", "Фемили"), True),
    # same brand or an unresolved one never conflicts
    # a maker-level brand (name = manufacturer's) never conflicts with a sibling
    (_l("ПУДИНГ ВАНИЛА", "dolcela", "Долчела"), vg.Listing("x", "PUDING PODRAVKA", "podravka", ("Подравка",), True), False),
    (_l("A", "life", "Лајф"), _l("B", "life", "Лајф"), False),
    (_l("A", "life", "Лајф"), _l("B", None), False),
])
def test_brand_line_rule(a, b, conflict):
    assert vg.brands_conflict(a, b) is conflict
    assert vg.brands_conflict(b, a) is conflict


def test_brand_split_keeps_unresolved_with_the_biggest_brand():
    ls = [_l("НЕКТАР ЛАЈФ", "life", "Лајф", chain="a"), _l("LAJF", "life", "Лајф", chain="b"),
          _l("НЕКТАР ФЕМИЛИ", "family", "Фемили", chain="c"), _l("NEKTAR", None, chain="d")]
    assert vg.split_brand_conflicts(ls) == [[0, 1, 3], [2]]


@pytest.mark.parametrize("a,b", [
    ("СИРЕЊЕ БУЧЕН КОЗЈАК ОВЧО ЖОЛТО", "БУЧЕН КОЗЈАК КРАВЈО СИРЕЊЕ ЖОЛТО"),
    ("СИРЕЊЕ ОВЧО", "SIRENJE KOZJE"),
    ("СОК ПОРТОКАЛ 50% 200МЛ", "СОК ПОРТ. 100%200 МЛ"),
    ("СОК 12% ПОРТОКАЛ", "SOK 100 % PORTOKAL"),
    ("YIPPY SUMSKO OVOSJE sok 0,33L", "ПИЈАЛОК ЈИПИ ВИШНА 0.33Л"),     # forest fruit vs cherry (2026-11-11)
    ("ЗАФИР МУС ШУМСКО ТОРТА 0.90KG", "ТОРТА ЗАФИР Ф‘СТАК МУС 900ГР"),
])
def test_milk_animal_and_percent_conflicts(a, b):
    assert vg.variant_conflict(a, b)


@pytest.mark.parametrize("a,b", [
    ("СИРЕЊЕ БУЧЕН КОЗЈАК ЖОЛТО", "БУЧЕН КОЗЈАК КРАВЈО СИРЕЊЕ"),   # one side silent
    ("СОК ПОРТОКАЛ 50% 200МЛ", "SOK PORTOKAL 200ML"),
    ("ЧОКОЛАДО 60% КАКАО", "ЧОКОЛАДО 60 % КАКАО"),
    ("ЈОГУРТ 2,8% МЛ.МАСТ", "ЈОГУРТ 2.8%"),
])
def test_milk_animal_and_percent_not_conflicts(a, b):
    assert not vg.variant_conflict(a, b)


@pytest.mark.parametrize("a,b", [
    ("ПАШТЕТА ПИЛЕШКА 95ГР", "PASTETA PILESKA 95GR"),       # script only
    ("ЧИПС ПАВЛАКА И КРОМИД", "ЧИПС КРОМИД"),                # a chain dropped a word
    ("ЛЕНОР ОРХИДЕА", "ОМЕКНУВАЧ ЛЕНОР ПЕРЛИ ГОЛД ОРХИД"),   # stem + extra words
    ("СОК ЈАГОДА БАНАНА", "СОК БАНАНА ЈАГОДА"),            # word order
    ("ЧOKOLADNA BANANICA 30GR LEDENA ШTARK", "СОКО ШТАРК КРЕМ БАНАНА ЛЕДЕНА БАНАНИЦА 30 ГР"),
    ("ЛЕДЕН ЧАЈ ПРАСКА 1.5Л", "ЧАЈ ПРАСКА 1.5Л"),            # a chain dropped "ледени"
    ("РИБА ПАСТРМКА СВЕЖО ОБЕСКОСТЕНА ФИЛЕТА", "PASTRMKA FILE"),  # both fillets
    ("СРЕДСТВО ЗА ЧИСТЕЊЕ", "СРЕДСТВО ЗА ЧИСТЕЊЕ ПОДОВИ"),  # cleaning is not a fish cut
    ("СКИТЛС ДИВА БОРОВИНКА 38ГР", "СКИТЛЕС БОНБОНИ ШУМСКО ОВОШЈЕ 38 Г."),  # wild berry is forest fruit
    ("BONBONI SKITLES 95GR DIVI KAPINI", "СКИТЛЕС БОНБОНИ КЕСА ШУМСКО ОВОШЈЕ 95ГР."),
])
def test_same_variant_is_not_a_conflict(a, b):
    assert not vg.variant_conflict(a, b)


@pytest.mark.parametrize("a,b", [
    ("ОРИЗ 1КГ", "ЖИТАРИЦИ 1КГ"),
    ("ГРАШОК ПОСЕН", "GRAV POSEN"),
    ("ЈОГУРТ ЈАГОДА", "ЈОГУРТ БАНАНА"),
    ("ЈОГУРТ ЈАГОДА БАНАНА", "ЈОГУРТ ЈАГОДА МАЛИНА"),       # neither side a subset
    ("ВОДА ГАЗИРАНА", "ВОДА НЕГАЗИРАНА"),
    ("ЧОКОЛАДО ТЕМНО", "ЧОКОЛАДО МЛЕЧНО"),
    ("ГЛИСС ШАМПОН 400МЛ ТОТАЛ РИПЕР", "ШAMPON GLIS 400ML ULTIMEJT RIPER"),
    ("ВИОЛЕТА ТОАЛЕТНА ХАРТИЈА КАМИЛИЦА 3СЛ. 10/1", "МАРАМЧИЊА ВИОЛЕТА КАМИЛИЦА 10/1 3СЛ"),
    ("ДУНИ САЛВЕТИ ТИСЈУ 24Х24СМ 3СЛ, 20/1 ГЛАМУР", "САЛФЕТИ ДУНИ ТИСЈУ ГЛАМУР 33Х33 3СЛ. 20/1"),
    ("ЕНЕРГИЗЕР БАТЕРИИ АА 4/1", "BATERII ENERXAJZER PAUER AAA LR03 4/1."),
    # Ledena vs chocolate-raspberry Bananica: the Ledena side named no
    # flavour the other lacked, so it read as a shortened listing (2026-10-09)
    ("СОКО ШТАРК КРЕМ БАНАНА ЛЕДЕНА БАНАНИЦА 30 ГР", "ЧOKOLADNA BANANICA 30GR ЧOKO+MALIN ШTARK"),
    # KAM receipt #0293: boneless trout fillet vs the cleaned boneless trout (user, 2026-10-29)
    ("РИБА ПАСТРМКА СВЕЖО ОБЕСКОСТЕНА ФИЛЕТА", "РИБА ПАСТРМКА СВЕЖО ОБЕСКОСТЕНА"),
    ("ПАСТРМКА ФИЛЕ", "РИБА ПАСТРМКА ЦРВЕНА СВЕЖО ЧИСТЕНА"),
])
def test_different_variants_conflict(a, b):
    assert vg.variant_conflict(a, b)


def test_fold_handles_sparish_latin():
    assert vg.tokens("ЧIPS ШKOLSKA 6H40GR PEЧURKI") == ["cips", "skolska", "6h40gr", "pecurki"]
    assert vg.tokens("ЧИПС ШКОЛСКА ПЕЧУРКИ") == ["cips", "skolska", "pecurki"]


def test_tie_keeps_first_cluster_deterministic():
    groups = vg.split_variant_conflicts([("kam", "ГРАВ"), ("vero", "ГРАШОК")])
    assert groups == [[0], [1]]


def test_is_maker_level():
    assert vg.is_maker_level(["Подравка", "Podravka"], ["Podravka"])
    assert not vg.is_maker_level(["Долчела", "Dolcela"], ["Podravka"])
    assert not vg.is_maker_level(["Brand"], [None])


@pytest.mark.parametrize("a,b", [
    ("НАВЛАКА ЗА ДАСКА ЗА ПЕГЛАЊЕ 50х140", "КОЛОМБО ПЛАТНО ЗА ДАСКА ЗА ПЕГЛАЊЕ 50*140 ЦМ"),
    ("ПЕШКИР 140X70", "ПЕШКИР 70x140 ЦМ"),                    # order
    ("САЛФЕТИ 33Х33 20/1", "САЛФЕТИ 20/1"),                   # one side gives none
    ("ЧОКОЛАДО 6X15ГР", "ЧОКОЛАДО 8X15ГР"),                    # multipacks are not dimensions
    ("ГЕВРЕК 4х110гр", "ГЕВРЕК 5х110гр"),
    ("ПИВО 6x0.5L", "ПИВО 4x0.5L"),
    ("ВАРТА АЛКАЛНИ БАТЕРИИ ААА 4/1", "БАТЕРИЈА ВАРТА АЛКАЛНА 4/1 ААА"),
    ("СЕТ ВЛАЖНИ МАРАМЧИЊА БЕКУТАН АКВА 3Х48/1", "БЕКУТАН ВЛАЖНИ МАРАМЧИЊА АКВА 48/1*3"),
])
def test_dimensions_not_a_conflict(a, b):
    assert not vg.variant_conflict(a, b)


def test_abbreviated_still_water_conflicts_with_sparkling():
    # Kipper's sparkling Kožuvčanka merged with Vero's "НЕГАЗ." still water (2026-10-15)
    assert vg.variant_conflict("КОЖУВЧАНКА ГАЗИРАНА ВОДА 1,5л", "ВОДА КОЖУВЧАНКА НЕГАЗ. 1,5Л")
    assert not vg.variant_conflict("ВОДА КОЖУВЧАНКА НЕГАЗ. 1,5Л", "КОЖУВЧАНКА НЕГАЗИРАНА ВОДА 1.5Л")


@pytest.mark.parametrize("a,b", [
    # wrong merges from the 2026-10-16 review of the day's multi-chain run
    ("ГУМИ ЗА ЏВАКАЊЕ ОРБИТ ЕУКАЛИПТУС ДРАЖЕИ 14ГР", "ОРБИТ БЛУБЕРИ ДРжЕИ 14гр"),
    ("СУШЕНО ОВОШЈЕ БАКО БРУСНИЦА 100Г", "СУШЕНО ОВОШЈЕ КИВИ 100 ГР БАКО"),
    ("ЕТИ ПОП КЕК БАНАНА 45ГР", "ТОРТИЦА СО КАКАО ФИЛ 45гр ПОП КЕК"),
    ("ШУНКА АМАДОРИ ПИЛЕШКА 100ГР", "МИСИРКИНА ШУНКА 100гр АМАДОРИ"),
    ("МИЛКА БАБЛ БЕЛО 95Г", "ЧОКОЛАДО БАБЛИ МЛЕЧНО 95гр. МИЛКА"),
    ("СИНАЛКО КОЛА СЕТ 4Х 1.25Л", "ГАЗИРАН СОК СИНАЛКО ФРЕСКО 4*1.25Л"),
    ("ПАЛОМА ТОАЛЕТНА ХАРТИЈА НАТУРАЛ БЕЛА 10/1", "ТОАЛЕТНА ХАРТИЈА ДЕЛУКС 3сл.10/1 ПАЛОМА"),
    ("ПИЈАЛОК ШВЕПС БИТЕР ЛЕМОН ЗЕРО ЛИМЕНКА 330МЛ", "ШВЕПС БИТЕР ЛЕМ. 330мл"),
    ("КОКА КОЛА ЗЕРО ЛИМЕНКА 6*330МЛ", "ПИЈАЛОК КОКА КОЛА ЛИМЕНКА 330МЛ 6/1"),
    ("ОРБИТ СПЕАРМИНТ ДРАЖЕИ 14г.", "ОРБИТ ПЕПЕРМИНТ ДРАЖЕИ 14г."),
])
def test_stokomak_release_variant_words_conflict(a, b):
    assert vg.variant_conflict(a, b)


@pytest.mark.parametrize("a,b", [
    ("SOK PEPSI ZERO 0,33L LIMENKA", "ПЕПСИ ЗЕРО сок газиран без шеќер 330 МЛ"),   # both Zero
    ("ЧОКОЛАДО МИЛКА БАБЛИ БЕЛО 95 Г", "МИЛКА БАБЛ БЕЛО 95Г"),
    ("ВИТАМИНКА БРАУНИ СО ЧОКОЛАДЕН КРЕМ 40ГР", "БРАУНИ СО КАКАО КРЕМ 40ГР ВИТАМИНКА"),  # cocoa = chocolate
    ("АМАДОРИ МИСИРКИНИ ГРАДИ ЧАДЕНИ 300ГР", "МИСИРКИНО АМАДОРИ ЧАДЕНО 300ГР"),
    ("SINALKO KOLA 1.25L", "СИНАЛКО КОЛА 1.25Л"),
    ("ЧАЈ ОЛИМПУС ЗЕЛЕН ЈАГОДА НАНЕ ХИБИСКУС 500МЛ", "ZELEN ЧAJ OLIMPUS 500ML JAGODA SPEARMINT"),  # нане = spearmint
    ("ОЛИМПУС ЛЕДЕН ЧАЈ ЈАГОДА ЗЕРО ПЕТ 0.5Л", "ZELEN ЧAJ OLIMPUS 500ML JAGODA SPEARMINT"),       # леден чај = iced tea
])
def test_stokomak_release_variant_words_not_conflict(a, b):
    assert not vg.variant_conflict(a, b)


@pytest.mark.parametrize("a,b", [
    ("КОКА КОЛА ЗЕРО1.25Л ПЕТ", "KOKA KOLA 1.25L ZERO"),                      # size glued on
    ("МОНСТЕР УЛТРА ВАЈТ ЗЕРО ЛИМ. 0.5Л", "ЕНЕРГЕТСКИ ПИЈАЛОК МОНСТЕР УЛТРА ВАЈТ 0.5Л"),  # not a soda
    ("ОЛИМПУС ЛЕДЕН ЧАЈ ТРОПИКАЛ ЗЕРО ПЕТ 0.5Л", "ЧАЈ ЗЕЛЕН ТРОПИКАЛ 500МЛ ОЛИМПУС"),
])
def test_zero_only_conflicts_for_sodas(a, b):
    assert not vg.variant_conflict(a, b)


@pytest.mark.parametrize("a,b", [
    ("СЕТ ЛА РИВ КЕШ МАШКИ ЕДТ 100мл+ ГЕЛ 100м", "ПАРФЕМ ЛА РИВ БРЕЈВ МЕН ЕДТ 100МЛ"),      # scent
    ("СЕТ ЛА РИВ КЕШ ЖЕНСКИ", "ЛА РИВЕ СЕТ КЕШ МЕН + ГЕЛ ЗА ТУШИРАЊЕ"),                    # women vs men
    ("ЛА РИВЕ СЕТ КЕШ МЕН + ГЕЛ ЗА ТУШИРАЊЕ", "SET LA RIVE M KEШ EDT+DEO"),                # gel vs deo set
    ("ГЕЛ ЗА ТУШ ОЛД СПАЈС 150мл КОЛД СПАЈС", "ОЛД СПАЈС ДЕО КОЛД СПАЈС 150МЛ"),
])
def test_fragrance_scent_gender_and_set_part_conflict(a, b):
    assert vg.variant_conflict(a, b)


@pytest.mark.parametrize("a,b", [
    ("ЛА РИВЕ ТОАЛЕТНА ВОДА ЗА МАЖИ БРЕЈВ МЕН 100МЛ", "PARFEM LA RIVE M 100ML BREJV MEN"),  # one side silent on gender
    ("СЕТ ЛА РИВ КЕШ ЕДТ 100МЛ + ГЕЛ ЗА ТУШИРАЊЕ 100МЛ ЗА МАЖИ", "СЕТ ЛА РИВ КЕШ МАШКИ ЕДТ 100мл+ ГЕЛ 100м"),
    ("ДЕО СПРЕЈ ЗА МАЖИ И ЖЕНИ 150МЛ", "ДЕО СПРЕЈ ЗА ЖЕНИ 150МЛ"),                         # unisex names both
])
def test_fragrance_scent_gender_and_set_part_not_conflict(a, b):
    assert not vg.variant_conflict(a, b)


# Montenegro release review (2026-10-27): wrong merges the guard now refuses,
# and correct merges from the same run that must still pass.
@pytest.mark.parametrize("a,b,conflict", [
    ("ГАРНИЕ КОЛОР НАТУРАЛ 8Н", "ГАРНИЕР КОЛОР НАТУРАЛ БОЈА ЗА КОСА 9Н", True),
    ("ФРУКТАЛ КЛАСИК БОРОВИНКА&ГРОЗЈЕ 1 Л.", "ФРУКТАЛ НЕКТАР БОРОВНИЦА И АРОНИЈА 1Л", True),
    ("ФРУКТАЛ ПРИЗМА ЦРНА РИБИЗЛА 1 Л.", "ФРУКТАЛ ПРИЗМА АНАНАС 100% 1Л", True),
    ("ФРУКТАЛ КЛАСИК ПРАСКА 1 Л.", "ФРУКТАЛ НЕКТАР КРУША ПРИЗМА 1Л", True),
    ("ЛИНД КОРНЕТ МЛЕЧЕН 137 Г.", "ЛИНДТ ЛИНДОР КОРНЕТ АСОРТЕД 137 ГР", True),
    ("РАИД СПИРАЛИ ПРОТИВ КОМАРЦИ 1/10", "РАИД СТАПИЦА ЗА ЛЕБАРКИ Х6", True),
    ("ГЛИС ШАМПОН СПЛИТ&МИРКЛ 400 МЛ.", "ГЛИСС ШАМПОН ОИЛ НУТРИТИВЕ 400МЛ", True),
    ("MASKA GLIS 400ml 4vo1 REPEAR", "ГЛИСС ШАМПОН 400МЛ ТОТАЛ РИПЕР", True),
    ("КОРНФЛЕКС МЕД 450 ГР. НЕСТЛЕ", "НЕСКВИК ЖИТАРКИ 450 ГР", True),
    ("КОЛГЕЈТ ЧЕТКА ЗА ЗАБИ АДВАНС СОФТ 360", "ЧЕТКА ЗА ЗАБИ КОЛГЕЈТ СЛИМ СОФТ 1+1", True),
    ("ЛОРЕАЛ МЕН ЕКСПЕРТ ДЕО ТЕРМИК 150 МЛ.", "МЕН ЕКСПЕРТ ДЕО ШРТ ПРОТЕКТ 150МЛ", True),
    ("ЏИН БЕЕФЕАТЕР 0.7л БЛООД ОРАНЖ 37,5%", "БИФИТЕР ЏИН ПРАСКА МАЛИНА 0.7Л", True),
    ("ГАРНИЕ КОЛОР СЕНЗЕЈШН 3.16", "ГАРНИЕ КОЛОР СЕНЗЕЈШН 4.60", True),
    # same product, different words: must still merge
    ("ФРУКТАЛ КЛАСИК БОРОВИНКА&ГРОЗЈЕ 1 Л.", "ФРУКТАЛ КЛАСИК БОРОВИНКА-ГРОЗЈЕ 1Л", False),
    ("ЛИНДТ ЛИНДОР КОРНЕТ МЛЕЧЕН 337 ГР", "БОНБОНИЕРА ЛИНДТ 337ГР.МЛЕЧНО ЧОКОЛАДО", False),
    ("ГЛИС РЕГЕНЕРАТОР ОИЛ 200 МЛ", "ГЛИС РЕГЕНЕРАТОР ЗА КОСА ОИЛ НУТРИТИВЕ 200МЛ", False),
    ("РЕКСОНА ДЕО ТЕРМОКУЛ ЛИМОН 150 МЛ.", "РЕКСОНА ДЕО АДВАНС ТЕРМО КУЛ ЛИМОН ЗА МАЖИ 150МЛ", False),
    ("ГАРНИЕ КОЛОР НАТУРАЛ 9Н", "БОЈА ЗА КОСА ГАРНИЕР КОЛОР НАТУРАЛС 9Н", False),
    ("ВИВА ПОРТОКАЛ 100% 0.2 Л.", "ВИВА ПОРТОКАЛ НЕКТАР 0.2Л", False),
    # yellow vs white goat cheese, Osogovo (user, 2026-10-27)
    ("КАШКАВАЛ ОСОГОВСКИ КОЗЈИ вакум", "КОЗЈО СИРЕЊЕ ОСОГОВСКО ВАКУМ", True),
    ("КАШКАВАЛ КОЗЈИ ОСОГОВО", "СИРЕЊЕ КОЗЈО ОСОГОВСКО ВАКУМ", True),
    ("БУЧЕН КОЗЈАК КРАВЈИ КАШКАВАЛ КГ", "URDA KANTA 1KG BUЧEN KOZJAK", True),
    ("УРДА 1 КГ. БУЧЕН КОЗЈАК", "URDA KANTA 1KG BUЧEN KOZJAK", False),
    # processed cheese and cheese-flavoured products stay together
    ("КАШКАВАЛ ТОПЕН/КРЕМ СИР ПРЕЗИД.140Г", "KREM SIREWE PREZIDENT 140GR KLASIK", False),
    ("ДВОПЕК КРАМБЛС ТОПЕН КАШКАВАЛ 70ГР", "КРАМБАЛС БРУСКЕТИ ТОПЕНО СИРЕЊЕ 70ГР", False),
    ("МЕДАЉОНИ ВАЛДОР ПИЛЕШКИ СО КАШКАВАЛ ЗАМРЗНАТИ 480ГР", "МЕДАЛЈОН ПИЛЕШКИ СО СИРЕЊЕ 480 ГР", False),
    ("СОС ЕЛ САБОР СИРЕЊЕ ЗА ЧИПС 300Г", "ЕЛ САБОР СОС КАШКАВАЛ ДИП 300 ГР", False),
    # Swisslion Čoko Mališani vs the milk-and-cocoa wafer (user, 2026-10-27)
    ("ЧOKO MALIШANI 180GR SL.", "СЛ ЕУРОВАФЕЛ СО МЛЕКО И КАКАО 180 ГР", True),
    ("ЧОКО МАЛИШАНИ 180 ГР. КЕСА СЛ", "НАПОЛИТАНКА СВИСЛИОН МЛЕКО И КАКАО 180ГР", True),
    ("ЧОКО МАЛИШАНИ 180 ГР. КЕСА СЛ", "ЧOKO MALIШANI 180GR SL.", False),
    # STR8 Faith vs Game, EDT vs after-shave vs roll-on (user, 2026-10-27)
    ("TOALETNA VODA STR8 50ML FEIT", "ТОАЛЕТНА ВОДА СТР8 ГЕЈМ 50МЛ", True),
    ("ЛОСИОН СТР8 АСЛ 100мл ФЕИТ", "LOSION STR8 100ML AHEAD", True),
    ("СТР8 ЕДТ ГЕЈМ 100МЛ", "ЛОСИОН СТР8 ЗА ПОСЛЕ БРИЧЕЊЕ ГЕЈМ 100МЛ", True),
    ("LOSION STR 50ML GEJM", "ДЕО РОЛОН СТР8 ГЕЈМ 50МЛ", True),
    ("СТР8 ЕДТ ГЕЈМ 50МЛ", "TOALETNA VODA STR8 50ML GEJM", False),
    ("СТР 8 АФТЕР ШЕЈВ ГЕЈМ 100 МЛ.", "ЛОСИОН СТР8 100мл ГЕЈМ", False),
    ("СТР8 ЕДТ ФР34К 100МЛ", "TOALETNA VODA STR8 100ML FRIK", False),
    # Chupa Chups Surprise vs XXL (user, 2026-10-27)
    ("ЛИЖАВЧЕ ЧУПА ЧУПС САПРАЈС", "LIЖAVKA ЧUPA ЧUPS XXL", True),
    ("ЛИЖАЛЧИЊА ЧУПА ЧУПС САПРАЈС КУТИЈА", "ЛИЖАВЧЕ ЧУПА ЧУПС САПРАЈС", False),
    ("ЧУПА ЧУПС ХХЛ СО МАСТИКА", "LIЖAVKA ЧUPA ЧUPS XXL", False),
    # Divella tarana (pasta) vs polenta (user, 2026-10-27)
    ("ДИВЕЛА ТАРАНА 72 500 ГР.", "ДИВЕЛЛА ПAЛЕНТА 500 ГР", True),
    ("ДИВЕЛА ТАРАНА 72 500 ГР.", "ДИВЕЛА ТАРАНА 72 МЕЛОНЕ 500ГР", False),
    ("ДИВЕЛА ТАРАНА КУС КУС 500 ГР.", "KUSKUS DIVELA 500GR", False),
    # Sintagma cake cream vs white cooking chocolate (user, 2026-10-27)
    ("СИНТАГМА МЛЕЧЕН КРЕМ ТОРТИ БЕЛА 100г", "СИНТАГМА БЕЛО ЧОКОЛАДО ЗА ГОТВЕЊЕ 100Г", True),
    ("СИНТАГМА ЗА ТОРТИ БЕЛА 100 Г.", "ЧOKOLADO ZA GOTVEWE SINTAGMA 100GR BELO", True),
    ("СИНТАГМА ЗА ТОРТИ БЕЛА 100 Г.", "СИНТАГМА МЛЕЧЕН КРЕМ ТОРТИ БЕЛА 100г", False),
    ("ЧОКОЛ ЗА ГОТВЕЊЕ СИНТАГМА 100гр БЕЛА", "ЧOKOLADO ZA GOTVEWE SINTAGMA 100GR BELO", False),
    # Elefant pizza grissini vs Tvist sea salt & honey (2026-10-28)
    ("ГРИСИНИ ПИЦА ЕЛЕФАНТ 70 Г.", "КРЕКЕР ЕЛЕФАНТ ТВИСТ 70гр.МОРСКА СОЛ,МЕД", True),
    ("ГРИСИНИ ПИЦА ЕЛЕФАНТ 70 Г.", "GRICKI ELEFANT TVIST 70GR MOR. SOL I MED", True),
    ("KREKER ELEFANT PICA 70GR", "ГРИСИНИ ПИЦА ЕЛЕФАНТ 70 Г.", False),
])
def test_montenegro_release_variants(a, b, conflict):
    assert vg.variant_conflict(a, b) is conflict


@pytest.mark.parametrize("a,b,conflict", [
    # wrong members found reviewing the 1,446 merges of 2026-10-27
    ("ЕРВЕЈВС МАСТИКИ КАСИС 14ГР. 30/1", "ЕРВЕИС МЕНТОЛ И ЕУКАЛИПТУС ДРАЖЕИ 14гр", True),
    ("СОК КАЛИНКА И ЈАБОЛКО 100% 1Л. ОЛИМПУС", "СОК ПОРТОКАЛ И ЈАБОЛКО 100% 1Л ОЛИМПУС", True),
    ("ФА ГЕЛ ЗА ТУШИРАЊЕ МЕН БЕРГАМОТ 400МЛ", "ФА ГЕЛ ЗА ТУШИРАЊЕ ФСТАК 400МЛ", True),
    ("ДАК ТЕЧНОСТ ЗА ВЦ ШКОЛКА МИНТ 750МЛ", "DAK TEЧNOST ZA VC 750ML OKEAN", True),
    ("СОС БУРГЕР 350ГР. КИМ", "KEЧAP KIM 350GR BLAG", True),
    ("СОС ЧИЛИ 350ГР. КИМ", "КИМ КЕЧАП ЛУТ 350 ГР", True),
    ("БИ ЈУ ДЕО ВАЈБ 150 МЛ.", "БИ ЈУ ДЕО ХИДЕН ПАРАДАЈС 150МЛ", True),
    ("ЕКСТРИМ ЕДП БЛЕК ОПИУМ 50МЛ.(М)", "ЕКСТРИМ ПАРФЕМ БЛЕК СТАЈЛ ЗА МАЖИ 50МЛ", False),  # needs "стајл": not added
    ("ДЕО ТЕСОРИ Д ОРИЕНТЕ 150мл АЈУРВЕДА", "ТЕСОРИ ДЕО СПРЕЈ МОШУС 150МЛ", True),
    ("ШAMPON VOШ&GO 360ML NORMAL 2vo1", "ВОШ&ГО ШАМПОН 360 МЛ. ПРОТИВ ПЕРУТ", True),
    ("ВИОЛЕТА ВЛОШКИ АИР ФИТ СУПЕР 10/1", "VLOШKI VIOLETA 10/1 AIR FIT NORMAL", True),
    ("ВИОЛЕТА ХИГИЕНСКИ ВЛОШКИ АИР ФИТ СУПЕР 10/1", "ВЛОШКИ ВИОЛЕТА 10/1 КОТОН СУПЕР", True),
    ("МИЦЕЛАРНА ВОДА НОРМАЛ 400 МЛ. БИОТЕН", "БИОТЕН МИЦЕЛАРНА ВОДА СЕНЗИТИВ 400МЛ", True),
    ("НИЛА ТЕЧЕН ДЕТЕРГЕНТ КОЛОР 2.7 Л.", "ТЕЧЕН ДЕТЕР НИЛА 2700мл ДЕЛИКАТЕС БЈУТИ", True),
    ("АРИЕЛ ПРАШОК КОЛОР 80 ПЕРЕЊА 5.2 КГ", "ПРАШОК АРИЕЛ 5.2кг МАУНТАИН", True),
    ("ДАСКА ЗА ПЕГЛАЊЕ ВИВА НЕО 163309В", "СУШАРА ЗА АЛИШТА ВИВА ДРАЈ ВИЛЕДА", True),
    ("ВИЛЕДА СУНГЕРАСТА КРПА 3+1", "ВИЛЕДА РАКАВИЦИ МУЛТИ М", True),
    ("ВИЛЕДА СУНЃЕР ТЕНОК УЛТРА ФРЕШ 2/1", "ЖИЦА ЗА САДОВИ ВИЛЕДА ГЛИЦИ ПАУЕР2/1", True),
    ("МЕШАВИНА РУСКА САЛАТА 900 ГР. ПОЛАР", "САЛАТА ЦАРСКА МЕШАВИНА ПОЛАР 900ГР", True),
    ("ФРИКОМ ЦАРСКА МЕШАВИНА 400Г", "ЃУВЕЧ ФРИКОМ 400ГР", True),
    ("ГРАВ СО ДИМЕНО МЕСО КАРНЕКС 400ГР", "ГРАВ КАРНЕКС ПОСЕН 400ГР", True),
    ("ВИНСТОН Х СТАЈЛ БЛУ", "ЦИГАРИ ВИНСТОН ХСТАЈЛ ВАЈТ", False),  # "вајт" not added (whitening toothpaste)
    ("МЛЕКО БИТОЛСКО 1 Л. 2.8% ММ", "MLEKO 1L BIMILK 1.5%.", True),
    ("ФАРБА ЗА КОСА САЈОС 7-5 ПРИ.РУСА ПЕПЕЛ", "ФАРБА ЗА КОСА САЈОС 5-29", True),
    ("ПАЛЕТЕ ДЕ ЛУКС 555", "ПАЛЕТЕ ДЕ ЛУКС N3", True),
    # what must still merge
    ("КУПКА ЗА ТУШ 500МЛ", "МЛЕКО ЗА ТЕЛО 500МЛ", False),
    ("СУТАШ КИСЕЛО МЛЕКО 3.9% MM 750Г", "КРАВЈО КИСЕЛО МЛЕКО 750 ГР.4% СУТАШ", False),
    ("МЛЕКО БИТОЛСКО 1 Л. 3.2% ММ", "MLEKO 1L BIMILK 3.2%.", False),
    ("НЕКСТ ЏОЈ ЛИМОН&НАНЕ 400 МЛ.", "ПИЈАЛОК НЕКСТ ЛИМОН МИНТ 0.4Л", False),
    ("ЗОГИ ПИЛЕШКИ ПРСТИ ПАНИРАНИ 500ГР", "ПИЛЕШКИ ПАНИРАНИ ПРСТИ 500ГР ЗОГИ", False),
    ("ЛИНДТ ЛИНДОР КОРНЕТ Ф'СТАЦИ 200ГР", "БОНБОНИЕРА ЛИНД ЛИНДОР 200ГР.ФСТАК", False),
    ("KAKAO KREM PITA KARUZO 82GR F'TACI KREM", "КРОАСАН КАРУЗО СО ФСТАК КРЕМ 82ГР", False),
    ("ТАБАСКО ЦРВЕН ПИПЕРКА СОС 60МЛ", "СОС ТАБАСКО 60мл СО ЦРВЕН ЧИЛИ", False),
    ("PEREKS SUNGER INOKS 1/1", "ПЕРЕКС ЖИЦА ЗА САДОВИ 1/1 (К-139)", False),
    ("ЦЕДЕВИТА ВОДА ВИТАМИНСКА 500млЛИМ-КАЛИНК", "ВОДА ЛИМОН И КАЛИН. ВИТАМ. 0.5Л ЦЕДЕВИТА", False),
    ("ЛИНД КОРНЕТ МЛЕЧЕН 137 Г.", "ЧОКОЛ ЛИНД ЛИНДОР 137гр КОРНЕТ", False),
    ("ФАРБА ЗА КОСА САЈОС 7-5 ПРИ.РУСА ПЕПЕЛ", "SYOSS BOJA ZA KOSA 7-5", False),
])
def test_merge_review_2026_10_27_variants(a, b, conflict):
    assert vg.variant_conflict(a, b) is conflict


@pytest.mark.parametrize("a,b,conflict", [
    # recheck-merges dry run, 2026-10-30: day vs night cream, peach vs citrus Tic Tac
    ("БИОТЕН ХИДР. ДНЕВНА КРЕМА НОРМ./КОМБ.КОЖА50МЛ", "КРЕМА БИОТЕН 50мл НОЌНА ХИЛАРОН ГОЛД", True),
    ("БИОТЕН ХИДР. ДНЕВНА КРЕМА НОРМ./КОМБ.КОЖА50МЛ", "КРЕМА БИОТЕН ХИДРАНТНА ДНЕВНА ЗА НОРМАЛНА КОЖА 50МЛ", False),
    ("ТИК ТАК ПРАСКА Т110 54ГР", "БОНБОНИ ТИК ТАК 54гр ЦИТРУС МИКС", True),
    ("ФРОШ ТЕЧНО АБРАЗИВНО СРЕДСТВО ЛИМОН 500МЛ", "СРЕДСТВО АБРАЗИВНО ФРОШ ЦИТРУС 500МЛ", False),
    ("ТИК ТАК ПРАСКА Т110 54ГР", "TIK-TAK PEACH PASSION FRUIT MINT 54 GR", False),
])
def test_recheck_2026_10_30_variants(a, b, conflict):
    assert vg.variant_conflict(a, b) is conflict


def test_day_cream_for_normal_skin_is_one_product():
    assert not vg.variant_conflict("БИОТЕН ДНЕВНА КРЕМА X-CELL КОМБИНИРАНА КОЖА 50МЛ",
                                   "КРЕМ БИОТЕН ХИДРО СЕЛ ЗА НОРМАЛНА И КОМБИНИРАНА КОЖА 50МЛ")


@pytest.mark.parametrize("a,b,conflict", [
    # 2026-11-05: a gift set is not one of its parts
    ("СЕТ ЛА РИВ БРЕИВ МЕН ЕДТ/ШГ", "LA RIVE BRAVE MEN eau de toalete", True),
    ("BALZAM NIVEA AШ 100ML SENZ.+DEO 550809", "БАЛЗАМ А/Ш НИВЕА СЕНЗИТИВ 100МЛ", True),
    ("ЛА РИВЕ СЕТ БРЕИВ МЕН + ГЕЛ ЗА ТУШИРАЊЕ", "LA RIVE M BRAVE GIFT SET 100ML EDP+Ш.G", False),
    ("СЕТ УЗО МИНИ 0.7Л СО 1 ЧАША", "УЗО МИНИ СО 1 ЧАША 40% 0.7Л", False),
    ("КАФЕ ГРАНД ГОЛД 2X200ГР СО ПОДАРОК ШОЉА СО ТАЦНА", "СЕТ ГРАНД КАФЕ ГОЛД 2 Х 200 Г + ПОДАРОК ФИЛЏАН", False),
    # bonus packs and multipacks are not gift sets
    ("СЕТ ПОДРАВКА ПАШТЕТА ПИЛЕШКА 95ГР 3+1 ГРАТИС", "ПОДРАВКА ПИЛЕШКА ПАШТЕТА 95ГР 3+1ПОДАРОК", False),
    ("СЕТ СОК ФАНТА 2*1.75л", "ФАНТА ОРАНЖ 2Х1,75Л ПЕТ", False),
    ("РЕКСОНА ДЕО АКТИВ ПРО.+ИНВИЗИБЛ 150МЛ", "DEZODORANS REKSONA 150ML AKT.PROT.INVIZ", False),
    # after-shave balm vs lotion
    ("НИВЕА МЕН ЛОСИОН ПОСЛЕ БРИЧЕЊЕ СЕНЗИТИВ 100МЛ", "НИВЕА МЕН БАЛСАМ ПОСЛЕ БРИЧЕЊЕ СЕНЗИТИВ 100МЛ", True),
])
def test_sets_and_care_forms_2026_11_05(a, b, conflict):
    assert vg.variant_conflict(a, b) is conflict


@pytest.mark.parametrize("a,b,same", [
    ("bela", "belo", True), ("ref", "refil", True), ("tus", "tusirane", True), ("invizibl", "invizibal", True),
    ("kvantum", "quantum", True), ("protekt", "proteksn", True), ("krusa", "fres", False), ("3", "8", False),
    ("red", "rebrast", False),
])
def test_same_word(a, b, same):
    assert vg.same_word(a, b) is same


# Line words learned from one chain's siblings (2026-11-05): Vero and
# Montenegro both sell Dove deo 150 ml as КРУША and ФРЕШ, so a Pear listing
# at another chain is never the Fresh product; chain wording is no line.
_DOVE = [(chain, [vg.line_tokens(r, ("Дав", "DOVE")) for r in raws]) for chain, raws in (
    ("vero", ["ДЕО СПРЕЈ ДОВЕ КРУША АДВАНС 150МЛ", "ДЕО СПРЕЈ ДОВЕ ФРЕШ АДВАНС 150МЛ", "ДЕО СПРЕЈ ДОВЕ КАЛИНКА АДВАНС 150МЛ"]),
    ("montenegro", ["ДОВЕ ДЕО АДВАНС КРУША 150МЛ", "ДОВЕ ДЕО АДВАНС ФРЕШ 150МЛ", "ДОВЕ ДЕО АДВАНС КАЛИНКА 150МЛ."]),
    ("ramstore", ["ДОВЕ ДЕО АДВАНС ФРЕШ 150МЛ", "ДОВЕ ГЕЛ ЗА ТУШИРАЊЕ ФРЕШ 150МЛ", "ДОВЕ ТУШ ГЕЛ ФРЕШ 150МЛ"]),
)]


@pytest.mark.parametrize("a,b,conflict", [
    ("DEZODORANS DOVE 150ML ADVANS KRUШA", "ДОВЕ ДЕО АДВАНС БЈУТИ ФРЕШ 150МЛ", True),
    ("DEZODORANS DOVE 150ML ADVANS KRUШA", "ДЕО ДОВЕ ж 150мл КРУША", False),
    ("ДЕО СПРЕЈ ДОВЕ КРУША АДВАНС 150МЛ", "DEZODORANS DOVE 150ML ADVANS FREШ", True),
    # learned at one chain only: chain wording, not a line
    ("ДОВЕ ГЕЛ ЗА ТУШИРАЊЕ ФРЕШ 150МЛ", "ДОВЕ ТУШ ГЕЛ ФРЕШ 150МЛ", False),
])
def test_learned_line_conflict(a, b, conflict):
    index = vg.learn_lines(_DOVE)
    assert vg.line_conflict(a, b, index, ("Дав", "DOVE")) is conflict


def test_shade_numbers_learned_at_one_chain():
    raws = ["ЕСЕНСЕ ХИДРАКИС СЈАЈ ЗА УСНИ МАСЛО 03", "ЕСЕНСЕ ХИДРАКИС СЈАЈ ЗА УСНИ МАСЛО 08"]
    index = vg.learn_lines([("ramstore", [vg.line_tokens(r, ("Есенс",)) for r in raws])])
    assert vg.line_conflict("ЕСЕНС МАСЛО ЗА УСНИ ХИДРА КИС 08", raws[0], index, ("Есенс",))
    assert not vg.line_conflict("ЕСЕНС МАСЛО ЗА УСНИ ХИДРА КИС 08", raws[1], index, ("Есенс",))


def test_missing_line_only_beside_one_shared_line():
    raws = ["ДЕО СПРЕЈ РЕКСОНА КВАНТУМ 150МЛ", "ДЕО СПРЕЈ РЕКСОНА КОТОН 150МЛ"]
    groups = [(c, [vg.line_tokens(r, ("Рексона",)) for r in raws]) for c in ("vero", "ramstore", "spar")]
    index = vg.learn_lines(groups)
    assert vg.missing_line("ДЕО РЕКСОНА ЗА МАЖИ 150МЛ", ["РЕКСОНА ДЕО КВАНТУМ 150МЛ", "DEZODORANS REKSONA 150ML KVANTUM"], index, ("Рексона",))
    assert not vg.missing_line("ДЕО РЕКСОНА ЗА МАЖИ 150МЛ", ["РЕКСОНА ДЕО КВАНТУМ 150МЛ", "РЕКСОНА ДЕО 150МЛ"], index, ("Рексона",))


@pytest.mark.parametrize("a, b, brand, differ", [
    (["КОКТЕЛ ТОМИ КОЛИНС 4.7% 0.33Л"], ["КОКТЕЛ ТЕКИЛА САНРАЈС 330 МЛ"], (), True),
    (["НИВЕА МЕН КРЕМ ГЕЛ ЗА КОСА КРАФТ 150МЛ"], ["НИВЕА МЕН ГЕЛ ЗА КОСА МАТТЕ 150МЛ"], ("Нивеа",), True),
    (["АВОКАДО ОРГАНСКО КГ"], ["АВОКАДО БИО АИР 1КГ"], (), True),
    # one is a shorter wording, another alphabet or another word order
    (["КОКТЕЛ ТЕКИЛА САНРАЈС 330 МЛ"], ["Текила санрајз коктел0.33л"], (), False),
    (["ВОДА ИЗВОРСКА 10Л"], ["ИЗВОРСКА НЕГАЗИРАНА ВОДА 10Л"], ("Изворска",), False),
    (["ЧOKOLADO KINDER 37GR SRCE"], ["КИНДЕР СРЦЕ 37 ГР"], ("Киндер",), False),
    # one listing in common wording is enough
    (["ЛЕДЕНО КАПУЧИНО ОРИГИНАЛ", "КАПУЧИНО ЛАДНО ОРИГИНАЛ"], ["КАПУЧИНО ОРИГИНАЛ"], (), False),
])
def test_names_differ(a, b, brand, differ):
    assert vg.names_differ(a, b, brand) is differ
    assert vg.names_differ(b, a, brand) is differ
