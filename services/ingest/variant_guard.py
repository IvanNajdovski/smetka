"""Cross-chain variant check for gold merges (2026-10-01). Pure functions, no
database and no model calls; build_gold_products wires them into
`_fits_existing()` and `compatible_groups()`.

Two chains list the same product with different words, so exact text can't
be compared. What can be compared is the *variant slot*: a flavor, grain,
legume, color, scent, meat, product line. Curated groups below hold mutually
exclusive members (each member is a set of spellings of one thing). Two
listings conflict when, inside one group, each side names a member the
other doesn't. A word one chain simply dropped is never a conflict (one
side's members a subset of the other's), and a word both sides share doesn't
matter.

Spellings are compared after a script fold: Spar writes Macedonian in Latin
with a few Cyrillic letters mixed in ("ЧIPS", "ШKOLSKA", "SEMIWA"), the
other chains in Cyrillic. `categorize._script_normalize` isn't used because
it maps ш to "sh" but Spar writes "S", and it removes punctuation without
spacing, gluing "ПИЛ/МИСИР" into one token. The fold below maps every
Macedonian letter to one ASCII letter, merging the pairs Spar can't tell
apart (ч/ц -> c, ш/с -> s, ж/з -> z, ќ/к -> k, ѓ/г -> g), and splits on
punctuation.
"""

from __future__ import annotations

import re
import unicodedata
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Sequence

_CYR = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "з": "z", "и": "i", "ј": "j", "к": "k",
    "л": "l", "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f",
    "х": "h", "ц": "c", "ч": "c", "ш": "s", "ж": "z", "ѓ": "g", "ќ": "k", "ѕ": "z", "љ": "l", "њ": "n",
    "џ": "d",
}
# Spar's stand-ins for letters ASCII lacks: w for њ, q for љ
_LATIN = {"w": "n", "q": "l"}


def fold(text: str) -> str:
    # strip Latin diacritics first (Štark, Čipsi, Đuvec) so brand names typed
    # with them meet Cyrillic and Spar's diacritic-less spelling
    text = unicodedata.normalize("NFKD", text.lower().replace("đ", "d"))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return "".join(_CYR.get(ch, _LATIN.get(ch, ch)) for ch in text)


def tokens(raw: str) -> list[str]:
    return [t for t in re.split(r"[^0-9a-z]+", fold(raw)) if t]


def _stem_match(token: str, stem: str) -> bool:
    # short stems must be a whole word ("пил" must not match "пилула")
    return token.startswith(stem) if len(stem) >= 4 else token == stem


# group -> members; a member is the spellings of one thing (Cyrillic, folded
# at import, so Spar's Latin spelling hits the same stems)
_RAW_GROUPS: dict[str, list[tuple[str, ...]]] = {
    # ориз vs житарици was the Lino case. "жито" (grain, any) counts as wheat
    # because Spar's "ЖITO" is KAM's "ПЧЕНИЧЕН" in the Elit rusk listings.
    "grain": [("ориз",), ("житар",), ("овес", "овсен"), ("пченица", "пченичн", "жито"), ("пченк", "кукуруз"),
              ("јачмен",), ("ржан", "ржен"), ("просо",), ("сусам",)],
    # грашок vs грав was the Karneks case
    "legume": [("грав",), ("грашок",), ("леќа", "леќи"), ("наут",), ("боран",), ("сочиво",)],
    "flavor": [("ананас",), ("банан",), ("јагод",), ("малин",), ("капин",), ("јаболк",), ("портокал", "оранж"),
               ("лимон", "цитрус", "citrus"), ("праск", "peach"), ("боровин", "боровниц", "блубер"), ("цреш", "вишн"), ("кајсиј",), ("манго",), ("киви",), ("грозј",),
               ("слив",), ("чоко", "какао"), ("бадем",), ("лешник",),
               # Fruktal juices merged across flavours (Montenegro release, 2026-10-27)
               ("арониј",), ("рибизл", "касис"), ("круш",),
               # Yippy forest fruit merged into cherry (Zegin, 2026-11-11)
               ("шумск", "дива", "диви", "вајлд", "wild"),
               # wrong merges in the 2026-10-27 run: Olympus pomegranate vs
               # orange, FA bergamot vs pistachio, Duck ocean vs mint, Kim
               # burger sauce vs ketchup. "Оригинал" and "млечно" were tried
               # and dropped: chains add them to the plain product.
               ("калин",), ("бергамот",), ("фстак", "фстац", "фтац", "фкстак", "пистач", "пистац", "pistach"),
               ("океан", "okean", "ocean"), ("бургер", "burger"),
               # Stokomak names flavours other chains spell or drop (2026-10-16)
               ("еукалипт",), ("брусниц",), ("спеармин", "спирмин", "нане", "минт", "mint"), ("пепермин",),
               # "ЛЕДЕНА БАНАНИЦА" (Štark's ice-cream one) is its own
               # flavour, not a plain bananica the other chain shortened
               ("леден",),
               ("пиперк", "паприк", "чили"), ("кечап",), ("кромид",), ("сирењ",), ("билк", "тревк"), ("домат",),
               ("ким",), ("лук",), ("оригано",), ("барбек",), ("печурк", "шампињон"),
               ("лаванд",), ("грчк",), ("цаѕик", "цазик", "цацик", "цаџик", "tzatziki"), ("камилиц",), ("орхид",), ("бамбус",), ("алое",), ("јасмин",)],
    # Milka Bubbly white vs milk (2026-10-16): "бело" alone is white chocolate
    "chocolate-type": [("темн",), ("млеч", "млек"), ("бел", "бело", "бела", "бели")],
    "color": [("црвен",), ("црн", "црна", "црно", "црни"), ("бел", "бела", "бело", "бели"), ("зелен",),
              ("жолт",), ("син", "сина", "сино", "сини", "блу", "blu"), ("розев",)],
    "meat": [("пилеш", "пилешк", "пил"), ("телеш",), ("свинск", "свињск"), ("говедск", "говед"),
             ("јагнеш",), ("ќурк", "мисирк")],
    "oil": [("сончоглед",), ("маслинов",), ("репичин",), ("кокос",)],
    # sheep/cow/goat milk cheeses and dairy (Бучен Козјак овчо vs кравјо). Only
    # the adjective forms: "козјак" is a brand, not a goat.
    "milk-animal": [("овчо", "овчи", "овча", "овчј", "овчк"), ("кравјо", "кравји", "кравја", "кравје", "кравј"),
                    ("козјо", "козји", "козја", "козје")],
    # Vero abbreviates still water "НЕГАЗ." (Kožuvčanka, 2026-10-15)
    "carbonation": [("негазир", "негаз"), ("газир",)],
    # Life vs Family (Nektar): two product lines of one maker whose text is
    # the only evidence when the brand column is empty. Only lines seen
    # conflicting in real data go here; the brand-line rule covers the rest.
    "product-line": [("лајф", "life"), ("фемили", "фамили", "family")],
    # Sinalco Fresco vs Cola, Paloma Deluxe vs Natural (2026-10-16)
    "soda-line": [("фреско", "fresko"), ("кола", "kola", "cola")],
    "paper-line": [("делукс", "deluks"), ("натурал", "natural")],
    # paper goods of one brand, scent and pack (Violeta camomile 10/1 3-ply
    # toilet paper vs tissues, 2026-10-10)
    "paper-type": [("тоалетн", "toalet"), ("марамчињ", "марамиц", "марамц", "maramcin", "maramic"),
                   ("брисач", "brisac"), ("салфет", "салвет", "salfet", "salvet")],
    # AA vs AAA batteries (Energizer, 2026-10-10); short stems match whole words only
    "battery-size": [("aa", "lr6"), ("aaa", "lr03")],
    # Gliss Total Repair vs Ultimate Repair (2026-10-10)
    "repair-line": [("тотал", "total"), ("ултимејт", "ultimejt", "ultimate"),
                    # Gliss Split & Miracle vs Oil Nutritive (2026-10-27)
                    ("сплит", "split"), ("нутрит", "nutrit"), ("суприм", "супрем", "suprim", "suprem")],
    # what a hair product is: Gliss 4in1 mask vs Total Repair shampoo (2026-10-27)
    "hair-product": [("шампон", "шапон", "sampon"), ("маска", "maska"),
                     ("регенератор", "regener", "балзам", "балсам", "кондиционер")],
    # Lindt Lindor cornet milk vs assorted (2026-10-27): only the adjective
    # forms, "млеко" (milk the drink) is too common
    "assortment": [("млечен", "млечна", "млечно", "mlecen", "mlecna"), ("асорт", "asort")],
    # yellow vs white cheese: Osogovo goat кашкавал vs козјо сирење (user,
    # 2026-10-27). A listing naming both ("сирење кашкавал") conflicts with
    # neither, as in every group.
    "cheese-type": [("кашкавал", "kaskaval"), ("сирењ", "sirew", "siren"),
                    # Bučen Kozjak кашкавал vs урда (user, 2026-10-27)
                    ("урда", "urda")],
    # Swisslion Čoko Mališani vs the milk-and-cocoa wafer, both 180 g (user,
    # 2026-10-27)
    "biscuit-line": [("малишан", "malisan"), ("наполитанк", "еуровафел", "napolitank", "eurovafel")],
    # Divella тарана 72 (pasta) vs палента vs кускус, all 500 g (user, 2026-10-27).
    # Montenegro's "ТАРАНА КУС КУС" names two and conflicts with neither.
    "milled-grain": [("палент", "palent"), ("тарана", "tarana"), ("кускус", "kuskus", "кус")],
    # Elefant grissini pizza vs Tvist sea salt & honey, both 70 g (2026-10-28)
    "snack-flavor": [("пица", "pica"), ("мед", "med")],
    # Sintagma white cooking chocolate vs its "млечен крем за торти" (user,
    # 2026-10-27)
    "baking-use": [("готвењ", "gotvew"), ("торт", "tort")],
    # Chupa Chups Surprise box vs XXL vs the plain lollipop (user, 2026-10-27)
    "lollipop-line": [("сапрајс", "saprajs", "surprise"), ("ххл", "xxl", "hhl"), ("мелоди", "melodi"),
                      ("крејзи", "krejzi", "crazy"), ("скелет", "skelet")],
    # Raid mosquito coils vs cockroach traps (2026-10-27)
    "pest-form": [("спирал",), ("стапиц",), ("спреј", "sprej")],
    # Nestle Corn Flakes honey vs Nesquik cereal (2026-10-27)
    "cereal-line": [("корнфлекс", "kornfleks"), ("несквик", "neskvik")],
    # Colgate Advance Soft 360 vs Slim Soft (2026-10-27)
    "toothbrush-line": [("адванс", "advans"), ("слим", "slim"), ("трипл", "tripl")],
    # L'Oreal Men Expert Thermic vs Shirt Protect (2026-10-27)
    "deo-line": [("терми",), ("ширт", "шрт", "shirt")],
    # La Rive Cash set vs Brave Men EDT, women's Cash set vs the men's
    # (2026-10-21). Only whole words: Zito's lone "м"/"ж" and Spar's "M"/"Ж"
    # are too short to trust.
    "gender": [("маж", "мажи", "машк", "мен", "men", "man"), ("жен", "жени", "женск", "вумен", "воман", "women", "woman")],
    "fragrance-line": [("кеш", "cash"), ("брејв", "бреив", "brave", "браве"), ("хероик", "heroik"), ("пасворд",),
                       ("екстрим", "ekstrim"), ("апсолут", "абсолут"), ("престиж",), ("квин", "куин"),
                       ("чојс", "чоис", "choice"), ("дона",), ("харизм",), ("дестин",), ("еликсир",), ("блури",),
                       ("амбер",), ("глоу",), ("џаст", "jast"), ("елегант",),
                       # STR8 lines (user, 2026-10-27: Faith and Game were one product)
                       ("гејм", "gejm", "game"), ("феит", "фејт", "feit", "faith"), ("ахед", "ахеад", "ahead"),
                       ("фрик", "фр34к", "frik", "freak", "fr34k"), ("рајс", "rise"), ("херо", "hero")],
    # what a fragrance product is: STR8 EDT vs after-shave lotion vs roll-on
    # were merged both ways (2026-10-27)
    "fragrance-form": [("едт", "edt", "тоалетн", "toaletn"), ("лосион", "losion", "асл", "asl", "афтер", "after"),
                       ("ролон", "rolon")],
    # what a gift set adds: La Rive Cash EDT + shower gel vs EDT + deo
    "set-part": [("гел", "gel"), ("део", "deo", "дезодоранс")],
    # after-shave balm vs lotion (Nivea Sensitive, 2026-11-05)
    "care-form": [("балзам", "балсам", "balzam", "balsam", "balm"), ("лосион", "losion", "lotion")],
    # 2026-10-27 merge review: B.U. Vibe vs One Love, Ekstrim Black Opium vs
    # Black Style, Tesori musk vs Ayurveda
    "scent-line": [("вајб", "vajb", "vibe"), ("сикрет", "sikret", "secret"), ("парадај", "paradaj", "paradise"),
                   ("опиум", "opium"), ("мошус", "mosus"), ("ајурвед", "ajurved")],
    # Wash&Go Normal vs anti-dandruff, Violeta Air Fit Normal vs Super, Biotén
    # micellar Normal vs Sensitive, Always Platinum night vs S1
    "skin-hair-type": [("нормал", "normal"), ("супер", "super"), ("најт", "ноќн", "najt", "night"),
                       ("сензит", "senzit"), ("првут", "прврут", "перут", "prvut")],
    # day vs night face cream (Biotén, 2026-10-30); not in the group above,
    # since a day cream can also be "for normal skin"
    "day-night": [("дневн", "dnevn"), ("ноќн", "најт", "najt", "night")],
    # Violeta Cotton Super vs Air Fit Super
    "pad-line": [("котон", "koton"), ("аир", "air")],
    # Nila Color vs Delicates, Ariel Color vs Mountain Spring
    "laundry-line": [("колор", "kolor", "color"), ("деликат", "delikat"), ("маунт", "mount")],
    # Vileda: board vs dryer, sponge cloth vs gloves, sponge vs steel scourer
    "cleaning-tool": [("крпа", "krpa"), ("сунѓер", "сунгер", "sunger"), ("ракавиц", "rakavic"), ("даска", "daska"),
                      ("сушар", "susar"), ("жица", "инокс", "zica", "inoks")],
    # frozen vegetable mixes (Polar, Frikom): Russian salad vs Carska vs Đuveč
    "veg-mix": [("царск", "carsk"), ("руск", "rusk"), ("ѓувеч", "guvec")],
    # Karneks beans: fasting vs with smoked meat
    "fasting": [("посн", "посен", "posn", "posen"), ("димен", "чаден", "месо", "dimen", "caden", "meso")],
    # KAM's cleaned (boneless) trout vs its trout fillet (user, 2026-10-29).
    # The fillet is "ОБЕСКОСТЕНА ФИЛЕТА" and names both, so a fillet wins
    # (variant_members). Adjective forms only: "чистење" is cleaning.
    "fish-cut": [("филе", "file"), ("чистена", "чистено", "чистени", "обескост", "obeskost")],
}

GROUPS: dict[str, list[tuple[str, ...]]] = {
    g: [tuple(fold(s) for s in member) for member in members] for g, members in _RAW_GROUPS.items()
}


# Strength percentages: "50%" vs "100%" fruit juice, 40% vs 50% rakija are
# different products. Chains report the same product loosely (vermouth 14.9
# vs 15, yogurt fat 3.2 vs 3.5, 0.1 vs 0, beer 4.5 vs 4.9), so two listings
# conflict only when every value on one side is at least 2 points away from
# every value on the other. One side not stating a percentage is no conflict.
_PERCENT = re.compile(r"(\d+(?:[.,]\d+)?)\s*%")
_PERCENT_GAP = 200  # hundredths of a point
# milk and dairy fat is stated tightly: Bitolsko 1.5% vs 2.8% were merged
# (2026-10-27), while 3.9% vs 4% is one yogurt
_DAIRY_GAP = 100
_DAIRY_WORDS = ("mleko", "jogurt", "pavlak", "kisel")


def percent_values(raw: str) -> frozenset[int]:
    return frozenset(round(float(m.replace(",", ".")) * 100) for m in _PERCENT.findall(raw))


# W x H sizes: Duni napkins 24Х24СМ vs 33Х33 are different products
# (2026-10-10). Not a multipack ("6X15ГР", "4х110гр", "6x0.5L"): a weight,
# volume or count unit after the second number rules it out, and so does a
# "/" on either side (wipes "3Х48/1", "48/1*3"). Order doesn't
# matter (50x140 = 140x50); listings conflict only when both give sizes and
# none is shared.
_DIMENSION = re.compile(
    r"(?<![\d.,/])(\d{1,3}(?:[.,]\d)?)\s*[xXхХ*]\s*(\d{1,3}(?:[.,]\d)?)(?![\d.,/])"
    r"(?!\s*(?:г|гр|грам|кг|мл|л|ком|пар|g|gr|kg|ml|l|kom|par|pcs)(?![a-zа-ш]))", re.I)


# Hair-dye shades: Garnier Color Naturals 8N vs 9N, Color Sensation 3.16 vs
# 4.60 (2026-10-27). Only in a hair-dye listing, so "1.5" litres or a "5N"
# elsewhere never count; both sides must state a shade and share none.
_DYE_WORDS = ("kolor", "color", "boja", "farba", "naturals", "senzejsn", "palet")
# Syoss "7-5", Palette "N3" and "555" (2026-10-27)
_SHADE = re.compile(r"(?<![\d.,/-])(\d{1,2}-\d{1,2})(?![\d.,/-])|(?<![a-zа-ш])[nн](\d{1,2})(?![\d.,])|(?<![\d.,])(\d{3})(?![\d.,%])(?!\s*(?:г|гр|кг|мл|л|g|gr|kg|ml|l|cc|сс|ц)(?![a-zа-ш]))|(?<![\d.,])(\d{1,2}(?:[.,]\d{1,2})?)\s*[nн](?![a-zа-ш])|(?<![\d.,])(\d{1,2}[.,]\d{1,2})(?![\d.,%])(?!\s*(?:г|гр|кг|мл|л|g|gr|kg|ml|l)(?![a-zа-ш]))", re.I)


def shade_values(raw: str) -> frozenset[str]:
    toks = tokens(raw)
    if not any(t.startswith(w) for t in toks for w in _DYE_WORDS):
        return frozenset()
    return frozenset("".join(m).replace(",", ".") for m in _SHADE.findall(raw))


def dimension_values(raw: str) -> frozenset[int]:
    out = set()
    for a, b in _DIMENSION.findall(raw):
        w, h = sorted(round(float(x.replace(",", ".")) * 10) for x in (a, b))
        out.add(w * 100000 + h)
    return frozenset(out)


# Sugar-free "Zero" soda: a chain never drops it from a cola or Schweppes, so
# Zero vs a listing without it is a conflict even though only one side names
# it (Coca-Cola Zero vs KAM's regular 6-pack, Schweppes Bitter Lemon Zero vs
# Kipper's regular, 2026-10-16). Every other group needs both sides to speak.
# Only for sodas: Monster Ultra and Olympus Zero teas are listed without
# "Zero" by some chains, so outside sodas the word is as droppable as any.
_ZERO_SCOPE = ("kola", "cola", "pepsi", "sveps", "schwep", "fanta", "sprajt")


# A gift set never shares a product with one of its parts: La Rive Brave set
# (EDT + shower gel) vs the EDT alone, Nivea balm + deo vs the balm
# (2026-11-05). What counts is an added item: "+ ГЕЛ", "/ШГ", "СО 2 ЧАШИ",
# "+ПОДАРОК ФИЛЏАН". The bare word "СЕТ" says nothing either way: chains put
# it on things that are always sets (manicure kits, hair-dye kits, Nivea gift
# boxes) and leave it off the same product (74 wrong splits in the
# 2026-11-05 review), so such a listing doesn't speak. Bonus packs ("+ 28 Г
# ПОДАРОК") and multipacks ("3+1", "2*1.75Л") aren't sets.
_SET_WORDS = ("set", "komplet", "gift", "podarok", "poklon")
_PART = "|".join((
    "гел", "gel", "део", "deo", "дез", "dez", "пена", "pena", "шампон", "sampon", "šampon", "балзам", "балсам", "balzam",
    "balsam", "крем", "krem", "лосион", "losion", "асл", "asl", "едт", "edt", "торб", "torb", "несесер", "neseser",
    "чаш", "cas", "čaš", "чaш", "филџан", "шољ", "шолј", "четк", "cetk", "паст", "past", "сапун", "sapun", "ролон", "rolon",
    "шг", "sg", "šg"))
_COUNT = r"(?:\d+\s*|две\s+|dve\s+|една\s+|edna\s+)?"
# "/" only before shower gel (Zito's "ЕДТ/ШГ"): "ТОПЕН/КРЕМ СИР" is one cheese
_SET_PLUS = re.compile(r"\+\s*" + _COUNT + r"(?:подарок\s+|podarok\s+)?(?:" + _PART + r")|/\s*(?:шг|sg|šg)(?![^\W\d_])", re.I)
_BONUS = re.compile(r"\+?\s*\d+(?:[.,]\d+)?\s*(?:мл|ml|гр|г|gr|g|кг|kg|ком|kom)?\.?\s*(?:подарок|podarok|поклон|poklon|гратис|gratis)", re.I)
_MULTIPACK = re.compile(r"\d+\s*[xXхХ*]\s*\d+|\d+\s*/\s*\d+|\d+\s*\+\s*\d+", re.I)
# "УЗО МИНИ СО 1 ЧАША", "SO DVE ЧAШI", "СО ПОДАРОК ШОЉА"
_SET_WITH = re.compile(r"(?<![^\W\d_])(?:со|so)\s+" + _COUNT + r"(?:подарок\s+|podarok\s+)?(?:чаш|cas|čaš|чaш|филџан|шољ|шолј|несесер|neseser|торб|torb)", re.I)


def is_set(raw: str) -> bool | None:
    """True: names an added item. False: a single product. None: says "СЕТ"
    but no item, which can be either."""
    stripped = _MULTIPACK.sub(" ", raw)
    if _SET_PLUS.search(_BONUS.sub(" ", stripped)) or _SET_WITH.search(raw):
        return True
    if any(t == "set" or t.startswith(_SET_WORDS[1:]) for t in tokens(_BONUS.sub(" ", raw))):
        return None
    return False


def _zero(toks: list[str]) -> bool:
    # prefix, not whole word: Vero glues the size on ("ЗЕРО1.25Л")
    return any(t.startswith("zero") for t in toks) and any(t.startswith(s) for t in toks for s in _ZERO_SCOPE)


def variant_members(raw: str) -> dict[str, frozenset[int]]:
    """group -> indices of the members the listing names."""
    toks = tokens(raw)
    # "леден чај" is iced tea, not the "ледена" flavour of Štark's Bananica
    toks = [t for i, t in enumerate(toks) if not (t.startswith("leden") and toks[i + 1:i + 2] and toks[i + 1].startswith("caj"))]
    # pistachio is "Ф'СТАК" / "Ф ‘СТАК" / "F'TACI" / "ФСТАК": glue the lone "ф" back on
    toks = [t + toks[i + 1] if t == "f" and toks[i + 1:i + 2] and toks[i + 1].startswith(("sta", "ta")) else t
            for i, t in enumerate(toks) if not (i and toks[i - 1] == "f" and t.startswith(("sta", "ta")))]
    out: dict[str, frozenset[int]] = {}
    pct = percent_values(raw)
    if pct:
        out["percent"] = pct
        if any(t.startswith(_DAIRY_WORDS) for t in toks):
            out["dairy"] = frozenset({1})
    dim = dimension_values(raw)
    if dim:
        out["dimension"] = dim
    shade = shade_values(raw)
    if shade:
        out["shade"] = shade
    if any(t.startswith(s) for t in toks for s in _ZERO_SCOPE):
        out["soda"] = frozenset({1 if _zero(toks) else 0})
    gift = is_set(raw)
    if gift is not None:
        out["set"] = frozenset({1 if gift else 0})
    for g, members in GROUPS.items():
        hit = frozenset(i for i, stems in enumerate(members) if any(_stem_match(t, s) for t in toks for s in stems))
        if hit:
            out[g] = hit
    # кашкавал vs сирење only tells two plain cheeses apart: processed cheese
    # is "топен кашкавал" at one chain and "крем сирење" at another, and a
    # product only flavoured with cheese says "со кашкавал"/"со сирење" or is
    # a sauce or dip
    if "cheese-type" in out and (any(t.startswith(("topen", "krem", "sos", "dip")) for t in toks)
                                 or any(a in ("so", "za") and b.startswith(("kaskaval", "sire", "siren"))
                                        for a, b in zip(toks, toks[1:]))):
        del out["cheese-type"]
    if out.get("fish-cut") == frozenset({0, 1}):
        out["fish-cut"] = frozenset({0})
    return out


def _conflicts(a: dict[str, frozenset[int]], b: dict[str, frozenset[int]]) -> list[str]:
    out = []
    for g in ("soda", "set"):
        if g in a and g in b and a[g] != b[g]:
            out.append(g)
    for g in a.keys() & b.keys():
        if g == "percent":
            gap = _DAIRY_GAP if "dairy" in a and "dairy" in b else _PERCENT_GAP
            if all(abs(x - y) >= gap for x in a[g] for y in b[g]):
                out.append(g)
        elif g in ("dimension", "shade"):
            if not a[g] & b[g]:
                out.append(g)
        elif g in ("soda", "set"):
            continue
        elif a[g] - b[g] and b[g] - a[g]:
            out.append(g)
    return out


def variant_conflict(a: str, b: str) -> bool:
    """True when the two listings name conflicting variants."""
    return bool(_conflicts(variant_members(a), variant_members(b)))


def split_variant_conflicts(listings: Sequence[tuple[str, str]]) -> list[list[int]]:
    """`listings`: (chain_id, raw_string). Returns index groups with no
    conflicting pair inside a group; one group when nothing conflicts. The
    biggest cluster (by chains, then rows) comes first and keeps the
    listings that name no variant at all, so a lone odd listing is the one
    split off."""
    mem = [variant_members(raw) for _, raw in listings]
    groups: list[list[int]] = [list(range(len(listings)))]
    while True:
        for gi, grp in enumerate(groups):
            bad = next((g for i in grp for j in grp if i < j for g in _conflicts(mem[i], mem[j])), None)
            if bad is not None:
                break
        else:
            return groups
        clusters: list[list[int]] = []
        neutral = [i for i in grp if bad not in mem[i]]
        by_sig: dict[frozenset[int], list[int]] = defaultdict(list)
        for i in grp:
            if bad in mem[i]:
                by_sig[mem[i][bad]].append(i)
        for sig, idx in sorted(by_sig.items(), key=lambda kv: -len(kv[1])):
            home = next((c for c in clusters if all(not (sig - mem[k][bad] and mem[k][bad] - sig) for k in c)), None)
            if home is None:
                clusters.append(list(idx))
            else:
                home.extend(idx)
        clusters.sort(key=lambda c: (-len({listings[i][0] for i in c}), -len(c), min(c)))
        clusters[0].extend(neutral)
        groups[gi:gi + 1] = [sorted(c) for c in clusters]
        groups.sort(key=lambda c: (-len({listings[i][0] for i in c}), -len(c), min(c)))


@dataclass(frozen=True)
class Listing:
    """One silver listing as the brand rule sees it. `brand_id` is the
    resolved brand (None = unresolved), `brand_names` every name that brand
    goes by: canonical_name, canonical_name_en, brand_aliases.raw_text."""
    chain_id: str
    raw: str
    brand_id: str | None = None
    brand_names: tuple[str, ...] = ()
    maker_level: bool = False


def _name_tokens(names: Sequence[str | None]) -> set[str]:
    out: set[str] = set()
    for n in names:
        toks = tokens(n or "")
        out.update(t for t in toks if len(t) >= 3 or len(toks) == 1)
        if len(toks) > 1:
            out.add("".join(toks))  # "Б.У." is one name, not two letters
    return out


def _near(a: str, b: str) -> bool:
    """At most one edit apart (insert, delete, substitute)."""
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) > len(b):
        a, b = b, a
    i = 0
    while i < len(a) and a[i] == b[i]:
        i += 1
    return a[i + 1:] == b[i + 1:] or a[i:] == b[i + 1:]


def _token_names(rt: str, nt: str) -> bool:
    """A listing word names a brand word: equal, an inflection or a longer
    form of it ("ЛАЈФ" / "ЛАЈФОВИ"), a clipped one ("ЧИПС" for "Чипси"), or a
    one-letter misspelling in a long word (ПЕЛИНКОВЕЦ / Pelinkovac)."""
    if rt == nt:
        return True
    if len(nt) >= 4 and rt.startswith(nt):
        return True
    if len(rt) >= 4 and nt.startswith(rt) and len(nt) - len(rt) <= 2:
        return True
    return len(rt) >= 6 and len(nt) >= 6 and _near(rt, nt)


def _squeeze(token: str) -> str:
    # Labello vs ЛАБЕЛО: a doubled letter in one script is single in the other
    return re.sub(r"(.)\1+", r"\1", token)


def mentions_brand(raw: str, brand_names: Sequence[str | None]) -> bool:
    """Does the listing's own text name this brand (after script folding)?
    Any word of any of the brand's names counts, so "Soko Štark" is named by
    "ШТАРК" and "Life Premium" by "ЛАЈФ"."""
    raw_toks = [_squeeze(t) for t in tokens(raw)]
    return any(_token_names(rt, nt) for nt in {_squeeze(t) for t in _name_tokens(brand_names)} for rt in raw_toks)


def brands_conflict(a: Listing, b: Listing) -> bool:
    """Brand-line rule. Chains file one product under the maker at one chain
    and under its product line at another (Vero "ЧИПС МАРБО ЧИПСИ" is brand
    Marbo, Ramstore's is brand Čipsi), so two different resolved brands are
    not by themselves a conflict. They are when NEITHER listing's text
    mentions the other's brand: Vero's text names Čipsi, so it is the same
    product; "TEREA" and "ХЕЕТС" (or Life and Family) name only their own.
    A maker-level brand (its name is its manufacturer's: Podravka, Bimilk,
    Vindija) never conflicts with a sibling line: chains file Dolcela
    pudding under Podravka at Spar and under Dolcela at Ramstore without
    either text naming the other. Callers apply this inside one brand
    family; different families are refused earlier."""
    if not a.brand_id or not b.brand_id or a.brand_id == b.brand_id:
        return False
    if a.maker_level or b.maker_level:
        return False
    return not (mentions_brand(a.raw, b.brand_names) or mentions_brand(b.raw, a.brand_names))


def split_brand_conflicts(listings: Sequence[Listing]) -> list[list[int]]:
    """Index groups with no conflicting pair inside. Listings are placed
    biggest brand first (by chains, then rows), each into the first group it
    doesn't conflict with; unresolved-brand listings ride with the first."""
    by_brand: dict[str, list[int]] = defaultdict(list)
    rest = []
    for i, l in enumerate(listings):
        (by_brand[l.brand_id] if l.brand_id else rest).append(i)
    order = sorted(by_brand.values(), key=lambda idx: (-len({listings[i].chain_id for i in idx}), -len(idx), idx[0]))
    groups: list[list[int]] = []
    for idx in order:
        for i in idx:
            home = next((g for g in groups if not any(brands_conflict(listings[i], listings[j]) for j in g)), None)
            if home is None:
                groups.append([i])
            else:
                home.append(i)
    if not groups:
        return [sorted(rest)] if rest else []
    groups[0].extend(rest)
    return [sorted(g) for g in groups]


def split_cross_chain(listings: Sequence[Listing]) -> list[list[int]]:
    """Brand-line split, then variant-word split inside each part. Biggest
    group (by chains, then rows) first."""
    out: list[list[int]] = []
    for part in split_brand_conflicts(listings):
        for grp in split_variant_conflicts([(listings[i].chain_id, listings[i].raw) for i in part]):
            out.append([part[k] for k in grp])
    return sorted(out, key=lambda g: (-len({listings[i].chain_id for i in g}), -len(g), min(g)))


def is_maker_level(brand_names: Sequence[str | None], manufacturer_names: Sequence[str | None]) -> bool:
    """A brand is the maker's own when one of its names equals the
    manufacturer's, compared after script folding."""
    norm = lambda ns: {re.sub(r"[^0-9a-z]", "", fold(n or "")) for n in ns} - {""}
    return bool(norm(brand_names) & norm(manufacturer_names))


# --- Line words learned from the data (2026-11-05) --------------------------
# The groups above are hand-written, so every new brand line slipped past
# them: Dove Pear vs Fresh, STR8 Wild Beat vs Red Code, Rexona Cotton vs
# Quantum, Bi-Ju Vibe vs Heartbeat, Essence shade 03 vs 08 were all merged
# on 2026-11-04/05. The chains already tell us which words are variants: a
# chain that lists one brand twice at one size lists two products, and the
# words that tell those two listings apart are that brand's line words. Two
# listings of the brand conflict when each names a line word the other
# lacks and some chain lists those two words as separate products ("contrast"
# pairs). Requiring the contrast keeps chain wording ("ТУШ ГЕЛ" vs "ГЕЛ ЗА
# ТУШИРАЊЕ") out: no chain sells those side by side.
_LINE_DROP = re.compile(
    r"\(?\s*КРАТОК\s+РОК\s*\)?|\(.*?\)|\d+(?:[.,]\d+)?\s*%|\d+[.,]\d+|\d+\s*/\s*\d+|\d+(?:[.,]\d+)?\s*[xXхХ*]\s*\d+(?:[.,]\d+)?"
    r"|\d+(?:[.,]\d+)?\s*(?:мл|ml|лит|лт|л|l|гр|г|gr|g|кг|kg|ком|kom|пар|par|см|cm|мм|mm|cc|сс)(?![a-zа-ш])\.?", re.I)
# chain wording, gender (the "gender" group handles it), product types and
# promo words: never a line, however chains word them
_LINE_STOP = frozenset(fold(w) for w in (
    "за", "со", "од", "на", "во", "и", "или", "без", "sa", "za", "so", "od", "na", "vo", "i",
    "део", "деo", "deo", "дезодоранс", "dezodorans", "антиперспирант", "спреј", "sprej", "spray",
    "мажи", "маж", "машки", "машка", "мен", "men", "man", "жени", "жена", "женски", "женска", "women", "woman", "lady",
    "едт", "edt", "едп", "edp", "тоалетна", "toaletna", "вода", "voda", "парфем", "парфемска",
    "ново", "нов", "нова", "new", "пак", "пакет", "акција", "akcija", "гратис", "gratis", "попуст", "мини",
    "сет", "set", "подарок", "podarok", "поклон", "бонбониера", "бомбониера", "бонбони",
    # what the product is, which chains word freely (2026-11-05 review: БОЈА
    # vs КОСА, СОК vs НЕКТАР, ГЕЛ vs САДОВИ were wrong splits)
    "коса", "kosa", "боја", "boja", "фарба", "farba", "farbi", "сок", "sok", "пијалок", "pijalok", "напиток",
    "чај", "caj", "филтер", "filter", "вино", "vino", "ликер", "liker", "ракија", "rakija", "виски", "viski",
    "паста", "pasta", "заби", "zabi", "храна", "hrana", "детергент", "deterdzent", "детерџент", "садови", "sadovi",
    "средство", "sredstvo", "производ", "светлина", "svetlina", "тацна", "tacna", "салама", "salama",
    "сос", "sos", "мајонез", "majonez", "преливот", "прелив", "preliv", "мачки", "кучиња", "кучe",
))
# one word, chains' spellings (ПАУЕР/ПОВЕР, КЕАР/КЕР) and synonyms (УСТА/УСНИ,
# ФАРБА/БОЈА, СТАПЧЕ/СТИК, НЕКТАР/СОК, ЛОСИОН/МЛЕКО for body care)
_LINE_SYN = {fold(a): fold(b) for a, b in (
    ("повер", "пауер"), ("павер", "пауер"), ("power", "пауер"), ("кер", "кеар"), ("care", "кеар"), ("kare", "кеар"),
    ("уста", "усни"), ("стапче", "стик"), ("стапчиња", "стик"), ("stick", "стик"), ("нектар", "сок"),
    ("лосион", "млеко"), ("milk", "млеко"), ("хани", "мед"), ("honey", "мед"), ("кокошкина", "пилешка"),
    ("кокошја", "пилешка"), ("кокошји", "пилешки"), ("секојдневни", "дневни"), ("секојд", "дневни"),
    ("ноисет", "лешник"), ("сечени", "сечен"), ("слајс", "сечен"), ("шише", "стакло"), ("стак", "стакло"),
)}


def _words(raw: str) -> list[str]:
    # tokens with digits split off letters: "2ЧАШИ" is "2" + "чаши"; a number
    # glued to one letter is a code ("В25" Glade season, "Н4" shade: the
    # shade group handles dyes), not a line number
    out = []
    for t in tokens(raw):
        parts = re.findall(r"\d+|[a-z]+", t)
        if len(parts) == 2 and len(parts[0]) == 1 and parts[1].isdigit():
            continue
        out.extend(_LINE_SYN.get(w, w) for w in parts)
    return out


def line_tokens(raw: str, brand_names: Sequence[str | None] = ()) -> frozenset[str]:
    """The words of a listing that could name its line: sizes, percents,
    promo words, the brand's own words and stop words dropped; numbers of up
    to 3 digits kept (shades "03", models "PCM 301")."""
    brand = {t for n in brand_names for t in tokens(n or "")}
    out = set()
    for t in _words(_LINE_DROP.sub(" ", raw)):
        if t in _LINE_STOP or t in brand or any(len(b) >= 4 and same_word(t, b) for b in brand):
            continue
        if t.isdigit():
            if len(t) <= 3:
                out.add(t.lstrip("0") or "0")
        elif len(t) >= 3:
            out.add(t)
    return frozenset(out)


def _latin_fold(t: str) -> str:
    # Zegin and dm write brand lines in Latin: QUANTUM, COTTON
    for a, b in (("qu", "kv"), ("ck", "k"), ("th", "t"), ("ph", "f"), ("tt", "t"), ("y", "i")):
        t = t.replace(a, b)
    return t


def same_word(a: str, b: str) -> bool:
    """Two spellings of one word across chains: equal, an abbreviation
    ("сенз." for "сензитив"), or one or two typos ("инвизибал"/"инвизибл")."""
    if a == b:
        return True
    if a.isdigit() or b.isdigit():
        return False
    a, b = _latin_fold(a), _latin_fold(b)
    if a == b:
        return True
    short, long_ = sorted((a, b), key=len)
    # "реф." for "рефил", "туш" beside "туширање"
    if len(short) >= 3 and long_.startswith(short):
        return True
    # adjective endings: бела/бело/бели, млечна/млечно
    if len(short) >= 4 and len(long_) - len(short) <= 1 and short[:-1] == long_[:len(short) - 1]:
        return True
    if len(short) >= 5:
        from rapidfuzz import fuzz
        from rapidfuzz.distance import OSA
        # dm's "улитмејт репеар" for Gliss "ултимате рипер", "протекшн"/"протект"
        return (OSA.distance(a, b) <= (2 if len(short) >= 8 else 1) or a[:5] == b[:5]
                or fuzz.ratio(a, b) >= 75)
    return False


@dataclass
class LineIndex:
    """One brand family's learned line words: `words` every word that took
    part in a contrast, `contrast` the pairs sold apart at two or more chains
    (shade and model numbers at one: chains rarely stock the same shades)."""
    words: frozenset[str] = frozenset()
    contrast: frozenset[frozenset[str]] = frozenset()
    _memo: dict[str, str | None] = field(default_factory=dict, repr=False, compare=False)

    def canonical(self, t: str) -> str | None:
        if t in self.words:
            return t
        if t not in self._memo:
            # a 3-letter abbreviation is too loose to name a line ("сок" is not "соката")
            self._memo[t] = None if len(t) < 4 or t.isdigit() else next(
                (w for w in self.words if len(w) >= 4 and same_word(t, w)), None)
        return self._memo[t]


def learn_lines(sibling_groups: Sequence[tuple[str, Sequence[frozenset[str]]]]) -> LineIndex:
    """`sibling_groups`: (chain, line tokens of one family's listings), one
    group per (chain, size). Two listings of a group that are the same words
    but one or two each (Dove deo КРУША / ФРЕШ, Rexona КВАНТУМ / КОТОН) are
    two versions of one thing: each word one has is contrasted with each the
    other has.
    A contrast seen at one chain only can be that chain's wording, so it
    counts from two chains up, except numbers (shade 03 vs 08)."""
    seen: dict[frozenset[str], set[str]] = defaultdict(set)
    bare: set[frozenset[str]] = set()  # seen only between listings sharing no word
    for chain, group in sibling_groups:
        uniq = list(set(group))
        if len(uniq) < 2:
            continue
        for i, p in enumerate(uniq):
            for q in uniq[i + 1:]:
                only_p, only_q = p - q, q - p
                if not only_p or not only_q:
                    continue  # one is just a longer wording of the other
                # one word each ("ДЕО СПРЕЈ РЕКСОНА КВАНТУМ" / "КОТОН"), or two
                # with something shared; anything wider is two unrelated products
                if len(only_p) > 2 or len(only_q) > 2 or len(p & q) < max(len(only_p), len(only_q)) - 1:
                    continue
                for x in only_p:
                    for y in only_q:
                        if not same_word(x, y):
                            k = frozenset((x, y))
                            if k not in seen and not (p & q):
                                bare.add(k)
                            elif p & q:
                                bare.discard(k)
                            seen[k].add(chain)
    # a pair seen only as the whole difference of two bare listings
    # ("СОК ФАНТА" / "ФАНТА ПЕТ") is often wording: three chains for those
    contrast = frozenset(k for k, chains in seen.items()
                         if len(chains) >= (3 if k in bare else 2) or all(w.isdigit() for w in k))
    return LineIndex(frozenset(w for k in contrast for w in k), contrast)


def _line_words(toks: frozenset[str], index: LineIndex) -> dict[str, str]:
    """token -> its learned line word, for the tokens that are one."""
    out = {}
    for t in toks:
        w = index.canonical(t)
        if w is not None:
            out[t] = w
    return out


def line_conflict(a_raw: str, b_raw: str, index: LineIndex | None, brand_names: Sequence[str | None] = ()) -> bool:
    """True when each listing names a line word the other doesn't, and some
    chain sold those two words as separate products."""
    if index is None or not index.contrast:
        return False
    ta, tb = line_tokens(a_raw, brand_names), line_tokens(b_raw, brand_names)
    wa, wb = _line_words(ta, index), _line_words(tb, index)
    all_a, all_b = set(_words(a_raw)), set(_words(b_raw))
    only_a = {w for t, w in wa.items() if not any(same_word(t, u) for u in all_b)}
    only_b = {w for t, w in wb.items() if not any(same_word(t, u) for u in all_a)}
    return any(frozenset((x, y)) in index.contrast for x in only_a for y in only_b)


def missing_line(raw: str, others: Sequence[str], index: LineIndex | None, brand_names: Sequence[str | None] = ()) -> bool:
    """A listing that names no line word at all ("ДЕО РЕКСОНА ЗА МАЖИ 150МЛ")
    joining listings that all name the same line word (КВАНТУМ): it can't say
    it's that line. Only this narrow case: a plain listing beside listings
    that just word the product more fully (Jameson 0.7 vs "ИРСКО ВИСКИ") is
    the usual chain habit, so the shared word must be a line word that some
    chain sold apart from another."""
    if index is None or not index.contrast or not others:
        return False
    if _line_words(line_tokens(raw, brand_names), index):
        return False
    shared = None
    for o in others:
        ws = set(_line_words(line_tokens(o, brand_names), index).values())
        shared = ws if shared is None else shared & ws
        if not shared:
            return False
    return True


def unshared_words(a_raw: str, b_raw: str, brand_names: Sequence[str | None] = ()) -> tuple[frozenset[str], frozenset[str]]:
    """The name words each listing has and the other lacks (numbers left out:
    the shade, size and line rules judge those)."""
    def rest(raw: str, other: str) -> frozenset[str]:
        others = set(_words(other))
        return frozenset(t for t in line_tokens(raw, brand_names)
                         if not t.isdigit() and not any(same_word(t, u) for u in others))
    return rest(a_raw, b_raw), rest(b_raw, a_raw)


def names_differ(a_raws: Sequence[str], b_raws: Sequence[str], brand_names: Sequence[str | None] = ()) -> bool:
    """True when no listing of one product is worded like, or as a shorter
    form of, any listing of the other: in every pair both sides name something
    the other lacks. The learned line words miss a variant no chain lists
    beside its sibling (Le Coq "ТОМИ КОЛИНС" joined "ТЕКИЛА САНРАЈС",
    2026-12-30). Too strict to refuse on: about 1 in 7 correct merges look
    like this (translations, "ГРАНУЛИ" for "ХРАНА"), so a person decides."""
    return bool(a_raws) and bool(b_raws) and all(
        all(unshared_words(a, b, brand_names)) for a in a_raws for b in b_raws)
