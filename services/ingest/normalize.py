"""Shared size-parsing, used by match.py when creating/updating products
(not by parsers/*.py — size is a product attribute, not a per-observation
one; parsing it once per product instead of on every price_observations row
matters at that table's scale, see services/ingest/CLAUDE.md).

Turns a raw product name into a ParsedSize (per-unit size_value/size_unit/
unit_type, plus an optional package_count for multipacks), or None if
nothing parseable was found — real strings often have no size at all
("ГИФТ ВАУЧЕР 500", a gift voucher) or one in a unit we don't track
(dimensions in cm, not weight/volume/count).

**A multipack's size_value is the PER-UNIT size, not the multiplied total**
— e.g. "8X15ГР" (an 8-pack of 15g bars) parses to size_value=15,
package_count=8, deliberately *not* size_value=120. An 8-pack of 15g bars
and a single 120g bar are different products a shopper would tell apart
even though they weigh the same in total; collapsing to a total would risk
fuzzy-matching them together. Total content, if ever needed, is a cheap
derived `size_value * (package_count or 1)`, not baked in here.

Patterns confirmed against real archived data across all 5 chains, not
guessed — see the size-format examples in each parsers/*.py docstring for
where a specific shape came from:
    "270ГР" / "75 ГР" / "190ГР."           plain weight, trailing junk
    "16,5 ГР"                              comma decimal
    "0.75Л" / "1.5Л" / "1л"                volume, case-insensitive unit
    "8X15ГР" / "10X8ГР" / "3 Х120МЛ" / "10*70МЛ"   multipack: qty (mult) x each
    "16КАПСУЛИ" / "16ком" / "6пар"         count
    "76/1" / "8/1"                         SPEC.md's pack-count notation
False-positive risks that must NOT be parsed as a size (deliberately
excluded, confirmed present in real data):
    "37.5%АЛК", "2.8%"                     percentages (alcohol/fat content)
    "70x140ЦМ", "19Х145" (no unit)         physical dimensions in cm, not a
                                            weight/volume/count — ЦМ isn't in
                                            _UNIT_TO_TYPE, and a bare "NxM"
                                            with no trailing unit token isn't
                                            matched at all
"""

import re
from dataclasses import dataclass

# order matters: longer/more specific tokens first so "ГР" doesn't shadow "ГРАМ"
_UNIT_TO_TYPE = {
    "КГ": ("weight", 1000.0),
    "Г": ("weight", 1.0),
    "ГР": ("weight", 1.0),
    "Л": ("volume", 1000.0),
    "МЛ": ("volume", 1.0),
    "КОМ": ("count", 1.0),
    "ПАРЧЕ": ("count", 1.0),
    "КАПСУЛИ": ("count", 1.0),
    "ПАР": ("count", 1.0),  # "пар" = pairs, e.g. "6пар", "102 ПАР."
    # Spar writes its units in Latin ("250GR", "1.5L", "500ML") — without
    # these, ~13k Spar rows parsed no size at all and the gold size guard
    # saw every one of them as "same size" (2026-09-30)
    "KG": ("weight", 1000.0),
    "G": ("weight", 1.0),
    "GR": ("weight", 1.0),
    "L": ("volume", 1000.0),
    "ML": ("volume", 1.0),
    # 2026-10-10, ~220 in-scope rows had no size: KAM/Stokomak "1кгр",
    # "0,5ЛИТ", Latin "22 KOM", Ramstore's mixed-script "300MЛ" (Latin M),
    # and "370 ЦЦ" (cc = ml, cup capacity)
    "КГР": ("weight", 1000.0),
    "ЛИТ": ("volume", 1000.0),
    "ЛТ": ("volume", 1000.0),
    "KOM": ("count", 1.0),
    "MЛ": ("volume", 1.0),
    "МL": ("volume", 1.0),
    "ЦЦ": ("volume", 1.0),
}
_UNIT_ALTERNATION = "|".join(sorted(_UNIT_TO_TYPE, key=len, reverse=True))

# "8X15ГР" / "10X8ГР" / "3 Х120МЛ" / "10*70МЛ" — qty, multiply sign (Latin X,
# Cyrillic Х, or *), each-unit amount, unit token
_MULTIPACK_RE = re.compile(
    rf"(\d+(?:[.,]\d+)?)\s*[xXхХ*hH]\s*(\d+(?:[.,]\d+)?)\s*({_UNIT_ALTERNATION})\b",
    re.IGNORECASE,
)
# plain "270ГР" / "75 ГР" / "190ГР." / "16,5 ГР" — not preceded by a "%" run
# not mid-number, and not the bonus half of "250+50MЛ" (_BONUS_RE reads
# those). A "+" with a space after it is an age or SPF mark ("SPF50+ 50ML",
# "6+ 50МЛ"), not a bonus, so the plain size after it still counts.
# (?<!\d-): the end of a range is not a size ("КНИГА ДЕТСКА 7-12Г" is ages 7-12);
# (?<!mg/): nor is a dose ratio ("BISOLVON 4 mg/5 ml sirup 200ml" is 200 ml);
# only after mg: "100/110ML" and "4/354МЛ" are real sizes. The 1 of a
# pack count is not a size: "САЛВЕТИ 20/1 Г.Г.КРЕМ" is not 1 g, "АРИЕЛ
# КАПСУЛИ 76/1 ПАР" not 1 piece (a litre or kg after it is: "ОЦЕТ 5/1 Л")
_PLAIN_RE = re.compile(
    rf"(?<!\d)(?!(?<=\d/)1\s*(?:Г|G|ПАР)\b)(?<!\d\+)(?<!\d-)(?<!\d–)(?<!mg/)(?<!mg/ )(?<!мг/)(?<!мг/ )(\d+(?:[.,]\d+)?)\s*({_UNIT_ALTERNATION})\b(?!\s*%)",
    re.IGNORECASE,
)
# "500+250МЛ ГРАТИС", "400+100GR", "250+120+20ML", "5+1 ЛИТ": a bonus pack,
# sized as its total (2026-10-10: these read as the bonus part alone, 250 ml).
# Not after F/Ф: "Ф50+50МЛ" is SPF50+ and 50 ml
_BONUS_RE = re.compile(
    rf"(?<![\d.,FfФф])((?:\d+(?:[.,]\d+)?\+)+\d+(?:[.,]\d+)?)\s*({_UNIT_ALTERNATION})\b(?!\s*%)",
    re.IGNORECASE,
)
# a bare "КГ"/"KG" word with no number, or "РЕФУС"/"REFUS" (loose, sold by
# weight: Spar's "DOMATI REFUS"): priced per kg (see parse_size). Not
# a weight class ("16+кг", "(4-8)КГ", dm's "16-КГ" on diapers) or a code ("KG-6", "КГ - 03"
# on slippers and hats); a "-50%" discount after it is fine
_BARE_KG_RE = re.compile(r"(?<![\w.,+)])(?<!\d-)(?:КГР|КГ|KG|РЕФУС|REFUS)(?!\w)(?!\s*-\s*\d+(?![\d%]))", re.IGNORECASE)
# "BECUTAN 6 SET (2x32) JUNIOR 16+ kg": on diapers "16+ kg" is the baby's
# weight class, not "sold by the kg" ("ОКТОПОД 4+ КГ" still is, 2026-11-07)
_DIAPER_WEIGHT_CLASS_RE = re.compile(
    # diaper words and brands only: "МАКСИ" also names a sausage sold by the kg
    r"(?<!\w)(?:ПЕЛЕН\w*|PELEN\w*|ГАЌИЧК\w*|GAKICK\w*|PANTS|ПЕНТС|BECUTAN|БЕЦУТАН|БЕКУТАН|PAMPERS|ПАМПЕРС|HUGGIES|ХАГИС"
    r"|PUFIES|ПУФИС|VIOLETA|ВИОЛЕТА|SLEEPY|СЛИПИ|CANBEBE|BABYLINO|БЕЈБИЛИНО)(?!\w)",
    re.IGNORECASE)
# Diapers sell by the piece; the "4-9кг" on them is the baby's weight class
# and "МАКСИ 4" the size number (2026-11-07: 84 rows had the weight class
# stored as grams, e.g. 9000 g). Counts as the chains print them: "56пар",
# "90п", "56 ПАРЧИЊА", "56/1", "/ 78", "(2x56)", "6-56пар" (size 6, 56
# pieces), or a trailing "48". Two or three digits, never followed by кг.
# packs bracketed or glued to the x ("(2x56)", "2Х32 ПАРЧИЊА"); spaced apart
# the first number is the size ("PAMPERS ACTIVE GP 4 X 76", "GP 8 x38")
_DIAPER_PACKS_RE = re.compile(r"\(\s*(\d{1,2})\s*[xXхХ]\s*(\d{2,3})(?!\d)|(?<![\d.])(\d{1,2})[xXхХ]\s*(\d{2,3})(?!\d)")
_DIAPER_COUNT_RES = [
    re.compile(r"(?<!\d)(\d{2,3})\s*(?:ПАРЧ\w*|ПАР|ПЦС|PCS|KOM|КОМ|П)\.?(?!\w)", re.IGNORECASE),
    re.compile(r"(?<![\d.,])(\d{2,3})\s*/\s*1(?![\d.,])"),
    re.compile(r"/\s*(\d{2,3})(?![\d.,])(?!\s*(?:КГ|KG)\b)", re.IGNORECASE),
    # "ВП 4 МАКСИ (52)", "МИНИ(46)": the count in brackets at the end (on
    # other goods a bracketed number is a shade: "КАРМИН (021)")
    re.compile(r"\(\s*(\d{2,3})\s*\)\s*$"),
    re.compile(r"(?<![\d.,\-–])(\d{2,3})\s*$"),
]


_DIAPER_COUNT_RANGE_RE = re.compile(r"(?<![\d.,])\d{2,3}\s*[-–]\s*\d{2,3}(?![\d.,])")


def _diaper_count(raw_string: str) -> "ParsedSize | None":
    text = re.sub(r"\d+(?:[.,]\d+)?\s*[-–]\s*\d+(?:[.,]\d+)?\s*(?:КГ|KG)\.?", " ", raw_string, flags=re.IGNORECASE)
    # a count range ("PAM.5/111-112", "6 / 48-50") states no one count: the
    # pack differs by market, and Eurofarm's "(110)" is likely the same box
    if _DIAPER_COUNT_RANGE_RE.search(text):
        return None
    m = _DIAPER_PACKS_RE.search(text)
    if m:
        packs, each = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
        return ParsedSize(value=float(each), unit="count", unit_type="count", package_count=int(packs))
    for rx in _DIAPER_COUNT_RES:
        m = rx.search(text)
        if m and 10 <= int(m.group(1)) <= 300:
            return ParsedSize(value=float(m.group(1)), unit="count", unit_type="count")
    return None


# SPEC.md's "76/1" / "8/1" pack-count notation — count of 1-unit items
# Not after a model code: "ERSA-510/1" is a hosiery model, not 510 pieces
# (3+ digits after a letter and a hyphen); "М-30/1" is still 30 eggs
_PACK_COUNT_RE = re.compile(r"(?<!\d)(?:(?<![^\W\d_]-)(\d+)|(?<=[^\W\d_]-)(\d{1,2}))\s*/\s*1\b")
# "ХАРТИЈА ЗА ПЕЧЕЊЕ 1/50 95070", "ЧАШИ КАРТОН 1/10": one pack of N pieces
# (Montenegro, stock codes after it). Not 1/2 (half a cake) or a fraction
_ONE_OF_N_COUNT_RE = re.compile(r"(?<![\w.,/-])1\s*/\s*(\d{1,3})(?![\d.,/])(?!\s*(?:M|М|MM|ММ|CM|СМ|ЦМ|\x22|ЦОЛ)(?!\w))", re.IGNORECASE)
# ...but a fraction of a pie or a flatbread ("ПИТА ВРТЕНА СО СИРЕЊЕ 1/4",
# "БУРЕК ... 1/4"), a 1/4" bit or chuck; nor a carton quantity on a single
# item ("ГАЈБА 1/20 (ПРАЗНА)" is one crate, "ПЕПЕЉАРА ... 1/24" one ashtray,
# "СЛАДОЛЕД ... 1/20" one ice cream, "ПАЛМИНО МАСЛО 1/20 ЛИМЕНКА" a 20 l can),
# a cut of a cheese wheel ("ПАРМЕЗАН РЕЏИАНО 1/8"), a 3-in-1 cable, olive tubs
_FRACTION_GOODS_RE = re.compile(
    r"(?<!\w)(?:ПИТ[АИ]|PIT[AI]|БУРЕК|BUREK|ТОРТ\w*|TORT\w*|ПАРЧЕ|ЛАЈБИЦ\w*|БИТ|BIT|ФУТЕР|"
    r"ГАЈБ\w*|ПЕПЕЉАР\w*|ПЕПЕЛНИК|ТАБАКЕР\w*|ЧОКАН|СТЕГАЧ|ЦИЛИНДАР|СЛАДОЛЕД|МАСЛО|ЛИМЕНКА|КАНТА|"
    r"ПАРМЕЗАН|PARMEZAN|GRANA|ГРАНА|БРАНЗИ|BRANZI|КАБЕЛ|KABEL|МАСЛИНКИ|MASLINKI)(?!\w)", re.IGNORECASE)

@dataclass
class ParsedSize:
    value: float  # per-unit size — see module docstring on multipacks
    unit: str  # "g" | "ml" | "count" — matches products.sizeUnit
    unit_type: str  # "weight" | "volume" | "count" — matches ProductUnitTypeEnum
    package_count: int | None = None  # e.g. 8 for "8X15ГР" — None means not a multipack
    bonus: float | None = None  # a bonus pack's free extra ("500+250МЛ": value 750, bonus 250)


def _to_float(s: str) -> float:
    return float(s.replace(",", "."))


# some raw strings write a large size using a period as a THOUSANDS
# separator, not a decimal point — "КОКА КОЛА 1.750МЛ" means 1750ml, not
# 1.75ml (confirmed live 2026-08-31: 116 real strings, 5 chains — dim,
# ramstore, vero, zito, zurmarket — e.g. "ФАНТА ОРАН` 1.250МЛ" (Fanta,
# clearly a 1.25L bottle), "КОНЗЕРВА ТЕО КУЧЕ 1.250гр" (dog food, 1.25kg),
# "СКОПСКО СМУТ 1.350МЛ" (a beer can, 1350ml) — a real product-comparison
# audit surfaced these as absurd ~1ml/~1g sizes). Scoped narrowly to avoid
# misreading a genuine decimal: only fires when the captured string has
# EXACTLY 3 digits after the period (the shape of thousands-grouping, unlike
# a real 1-2 decimal place value like "1.35" or "0.5") AND the unit's own
# to_base is 1.0 (Г/ГР/МЛ — i.e. the unit IS the base gram/ml already, so a
# genuine decimal there would mean a sub-1-unit product, physically
# implausible for anything sold in a grocery store). Units with to_base=1000
# (КГ, Л) are untouched — 3 decimal places there ("1.350КГ" = 1.35kg) is
# normal precision, not a grouping artifact.
# "1,750Г" is the same with a comma (Zbregov yoghurt, 2026-11-12)
_THOUSANDS_GROUPED_RE = re.compile(r"^\d{1,3}[.,]\d{3}$")  # with a comma only one leading digit: "Ф20,150МЛ" is SPF 20, 150 ml


def _to_float_scaled(value_str: str, to_base: float) -> float:
    if to_base == 1.0 and _THOUSANDS_GROUPED_RE.match(value_str) and ("." in value_str or value_str[0] != "0" and len(value_str) == 5):
        return float(value_str.replace(".", "").replace(",", ""))
    return _to_float(value_str) * to_base


# "1,5Л 5+1 ГРАТИС" (six bottles) and "0,75Л 1/6" (a six-pack) — a pack of
# the plain size, not the single bottle; without this the gold size guard
# let the 6-pack join the single (2026-09-30: Maja, Izvorska)
# "5+1", "4 + 1 ГРАТИС", "1+ 1": not "SPF50+ 50ML" / "6+ 50МЛ", where a
# unit follows the second number (an age or SPF mark, then the size)
# Not "0.7Л22 + 2 ЧАШИ" (2026-11-07: read as 24 bottles): a number glued to a
# letter is a code, and "+ 2 ЧАШИ" is two free glasses
_PLUS_PACK_RE = re.compile(
    rf"(?<![\w.,/])(\d{{1,2}})\s*\+\s*(\d{{1,2}})(?![\d%])(?!\s*(?:{_UNIT_ALTERNATION})\b)"
    r"(?!\s*(?:ЧАШ|CHAS|ČAŠ|ЧAШ)\w*)", re.IGNORECASE)
_ONE_OF_N_RE = re.compile(r"(?<![\d.,])1\s*/\s*(\d{1,2})(?!\d)")


# "18Г 8/1", "СЕТ ПИВО 4/1 0.5Л", "1/2" beside a weight/volume: N pieces of
# that size. Only 2-24 and only next to a real weight/volume (parse_size's
# plain branch), so a count size like "ВЛАЖНИ 72/1" is untouched
_N_OF_ONE_RE = re.compile(r"(?<![\d.,/])([2-9]|1\d|2[0-4])\s*/\s*1(?![\d.,])")


def _promo_pack_count(raw_string: str) -> int | None:
    m = _PLUS_PACK_RE.search(raw_string)
    if m:
        n = int(m.group(1)) + int(m.group(2))
        return n if n > 1 else None
    m = _ONE_OF_N_RE.search(raw_string)
    if m and int(m.group(1)) > 1:
        return int(m.group(1))
    m = _N_OF_ONE_RE.search(raw_string)
    if m:
        return int(m.group(1))
    return None


# "Ф50+50МЛ", "SPF50+50ML": an SPF mark glued to the size; spaced out so the
# "+" reads as a mark, not a bonus pack (100 ml)
_SPF_RE = re.compile(r"((?:SPF|СПФ|[FФ])\s?\d{1,2})\+(?=\d)", re.IGNORECASE)
# Zito runs a lowercase unit straight into the next word ("80грКРОМИД",
# "750млВРАНЕЦ"), so the unit's \b never matches: 227 silver rows had no
# size. A lowercase unit before an uppercase letter is a word break.
_UNIT_RUN_ON_RE = re.compile(r"(?<=\d)(кгр|кг|гр|г|мл|лит|л|ком)(?=[А-ЯЀ-ЏA-Z])")


# dm.mk's names come from OCR of a flipbook, which reads 0 as О and 3 as З
# right before a unit: "44ОМЛ" (440), "ЗОМЛ" (30), "з00МЛ" (300), "8оомл"
# (800). 658 of 22,493 dm listings (2026-10-21). Only a run touching the unit
# and not inside a word, holding a real digit or starting with З; one that
# would start with 0 ("ООМЛ") stays unreadable.
_OCR_SIZE_RE = re.compile(
    rf"(?<![^\W\d_])([0-9ОоOoЗз]*[0-9][0-9ОоOoЗз]*|[Зз][0-9ОоOo]+)(?=\s?(?:{_UNIT_ALTERNATION})\b)", re.IGNORECASE)
_OCR_DIGIT = str.maketrans("ОоOoЗз", "000033")


def _fix_ocr_size(raw_string: str) -> str:
    def fix(m: re.Match) -> str:
        digits = m.group(1).translate(_OCR_DIGIT)
        return digits if digits[0] != "0" else m.group(1)
    return _OCR_SIZE_RE.sub(fix, raw_string)


# razor refills counted by name: "МАК3 ЈАГЛЕН 4 РЕЗЕРВИ", "МАХ 3 РЕГУЛАР 8
# ПАТРОНИ", "МАК 3 4РЕФИЛ", Zito's "ЧАРКИ 4ЦТС" (2026-10-27: unparsed, so
# the size guard put 2-, 4- and 8-packs in one gold product). Not a model
# number ("МАХ 3 РЕЗЕРВИ" is Mach3 refills, count unknown), and not a razor
# sold with cartridges ("ДРШКА СО 2 ПАТРОНИ"), which must not meet a 2-refill pack
_REFILL_COUNT_RE = re.compile(
    r"(?<![\d.,/+])(\d+)\s*(?:РЕЗЕРВИ|РЕЗЕРВА|ПАТРОНИ|ПАТРОНА|РЕФИЛ|ЦТС|REZERVI|REZERVA|PATRONI|PATRONA|REFIL)(?!\w)",
    re.IGNORECASE)
_RAZOR_MODEL_RE = re.compile(r"(?:МАХ|МАК|МАЧ|МАЏ|МАКС|MACH|MAH|MAЧ|MAK|ФЈУЖН|FUSION|СЕНЗОР|SENSOR)\s*$", re.IGNORECASE)
_RAZOR_HANDLE_RE = re.compile(r"(?<!\w)(?:РАЧКА|ДРШКА|ДРЖАЧ|РАЗОР|РЕЈЗОР|RAZOR|RAЧKA|DRШKA|БРИЧ|СТАРТ)", re.IGNORECASE)
# "ЖИЛЕТ СО 2 РЕЗЕРВИ", "СЕНЗОР КОМФОРТ + 8 ПАТРОНИ": refills that come with
# a razor or a roller, not a refill pack
_WITH_RE = re.compile(r"(?:(?<!\w)(?:СО|SO)|\+)\s*$", re.IGNORECASE)


# pharmacy pack counts (Zegin, 2026-10-28: 1,576 of 2,025 staged rows had no
# size): "x 30tbl.", "30 tableti", "x 20 kesicki", "cps.x30", "amp X 20",
# "10 kaps"; dm's "50 ПАРЧИЊА" (2026-10-30: 874 rows). A dosage ("200 mg") is not a size and isn't read here. Only
# when no weight or volume is printed: "30 ТАБЛЕТИ 540Г" is 540 g in all.
_DOSE_FORM = r"(?:tbl|tab|tablet\w*|табл|таблет\w*|cps|caps\w*|kaps\w*|капс\w*|kesic\w*|kesi\w*|kes|кесич\w*|кеси\w*|ќесич\w*|парчиња|amp\w*|ампул\w*|supp\w*|супоз\w*|drg|пастил\w*|pastil\w*|sachet\w*|sase\w*)"
_DOSE_COUNT_RE = re.compile(rf"(?<![\d.,])(\d+)\s*(?:film\.?\s*obl\.?\s*)?{_DOSE_FORM}\.?(?![\w])", re.IGNORECASE)
# "cps.x30" and "cps.100 x 700" (100 capsules of 700 mg), not "tbl. 30/200mg"
# or "cps.4 mg x 60" (a dose)
_DOSE_FORM_X_RE = re.compile(rf"(?<!\w){_DOSE_FORM}(?:\.?\s*[xх*]|\.(?=\d))\s*(\d+)(?![\d.,])(?!\s*(?:mg|мг|mcg|g|г|ml|мл)\b)", re.IGNORECASE)
_X_COUNT_FORM_RE = re.compile(rf"(?<!\w)[xх*]\s*(\d+)\s*{_DOSE_FORM}\.?(?![\w])", re.IGNORECASE)


# a count printed last with no unit (Zegin and dm, 2026-10-30): "pads x 70",
# "sek.vl./50", "(9-14kg)/40 MAXI". Only at the end ("X2 PINK" is a product
# name), not after a digit ("40х50" is a dimension, "6*60" may be grams,
# "KG-6 09/24" a code), and under 1000 ("Х1396", "БХ/9717" are codes)
_TRAILING_X_RE = re.compile(r"(?<![\w.,])(?<!\d\s)[xх*]\s*(\d{1,3})\s*(?:\([^)]*\)\s*)?$", re.IGNORECASE)
_TRAILING_SLASH_RE = re.compile(r"(?:(?<=[^\W\d_])|(?<=[.)]))(?<!\d[^\W\d_])\s*/\s*(\d{1,3})(?:\s+(?!(?:mg|мг|g|г|ml|мл|l|л)\b)[^\W\d_]+)?\s*$", re.IGNORECASE)


def _trailing_count(raw_string: str) -> ParsedSize | None:
    m = _TRAILING_X_RE.search(raw_string)
    if m and int(m.group(1)) > 0:
        return ParsedSize(value=float(m.group(1)), unit="count", unit_type="count")
    m = _TRAILING_SLASH_RE.search(raw_string)
    if m and int(m.group(1)) > 1:
        return ParsedSize(value=float(m.group(1)), unit="count", unit_type="count")
    return None


def _dose_count(raw_string: str) -> int | None:
    for rx in (_X_COUNT_FORM_RE, _DOSE_FORM_X_RE, _DOSE_COUNT_RE):
        m = rx.search(raw_string)
        if m and int(m.group(1)) > 0:
            return int(m.group(1))
    return None


def _refill_count(raw_string: str) -> int | None:
    if _RAZOR_HANDLE_RE.search(raw_string):
        return None
    for m in _REFILL_COUNT_RE.finditer(raw_string):
        before = raw_string[:m.start()]
        if not _RAZOR_MODEL_RE.search(before) and not _WITH_RE.search(before):
            return int(m.group(1))
    return None


_PACK_COMMA_RE = re.compile(r"(\d+/\d+),(?=\d)")
_STATIONERY_RE = re.compile(r"(?<!\w)(ТЕТРАТКА|ТЕТРАТКИ|БЛОК|НОТЕС|TETRATKA|NOTES|ХАРТИЈА|HARTIJA)(?!\w)", re.IGNORECASE)
_SHEETS_RE = re.compile(r"(\d+)\s*(Л|L)\.?(?!\w)", re.IGNORECASE)


# article codes ending in Л/L, not litres (2026-11-05: 145 rows over 100 l):
# letters glued to 3+ digits ("Р51810Л", "ЦЊ302480Л", "СА103Л-2", "СК-160Л-НБ",
# "DM-3405 L"), a code that starts with the unit after a space ("Л-248",
# "3/1 L-00901"; glued to a size it's a model: "15.3л-345", "15Л-7004" are
# litres)
_LITRE_CODE_RE = re.compile(
    r"(?<![^\W\d_])(?:[^\W\d_]{1,3}-?\d{3,}(?:[.,]\d+)?\s?[ЛL](?![^\W\d_])(?:-\w+)?|(?<![\d.,])[ЛL]-\d+)",
    re.IGNORECASE)
_LITRES_RE = re.compile(r"\d+(?:[.,]\d+)?\s?(?:ЛИТ|ЛТ|Л|L)\.?(?!\w)", re.IGNORECASE)
# over 100 l only bags, bins, boxes and freezers are real ("ВРЕЌИ 120Л");
# anything else is a code or a typo ("ШАМПОН 950Л", "СИЈАЛИЧКИ 200Л" lamps,
# "ХУЛАХОПКИ 134Л ЛЛ"), and nothing sold here holds 1000 l
_LARGE_VOLUME_ML = 100_000
_MAX_VOLUME_ML = 1_000_000
_LARGE_CONTAINER_RE = re.compile(
    r"(?<!\w)(?:ВРЕЌ|ВРЕК|КЕС|VRE]|VREĆ|VREC|KES|КУТИЈ|САНДАК|ТОРБ|КАНТ|KANT|КОНТЕЈНЕР|ЗАМРЗНУВАЧ|ФРИЖИДЕР|ЛАДИЛНИК)",
    re.IGNORECASE)


# eggs are never litres: "ЈАЈЦА 10/1 Л" is ten large eggs
_EGGS_RE = re.compile(r"(?<!\w)(?:ЈАЈЦА|JAJCA)(?!\w)", re.IGNORECASE)
_EGG_CLASS_RE = re.compile(r"(?<!\w)(?:XL|ХЛ|L|Л|M|М|S)(?!\w)", re.IGNORECASE)


def _implausible(size: ParsedSize | None, raw_string: str) -> bool:
    return bool(size and size.unit == "ml" and size.value > _LARGE_VOLUME_ML and (
        size.value > _MAX_VOLUME_ML or not _LARGE_CONTAINER_RE.search(raw_string)))


# Not sizes or packs (2026-11-12 review of names): a brandy's star rating
# ("МЕТАКСА 5* 700МЛ" is one bottle), "2/1"/"3/1" on a shampoo or micellar
# water (2-in-1, 3-in-1: "ИПЕК ШАМПОН 2/1 600МЛ" is 125 ден), a needle's gauge
# ("IGLA 22G ... /100" is 100 needles, not 22 g)
_STAR_RATING_RE = re.compile(r"(?<=\d)\*(?=\s)")
_BRANDY_RE = re.compile(r"(?<!\w)(?:МЕТАКСА|METAXA|БРЕНДИ|BRANDY|КОЊАК|KONJAK)(?!\w)", re.IGNORECASE)
_N_IN_ONE_RE = re.compile(r"(?<![\d.,/])([23])\s?/\s?1(?![\d.,/])")
_N_IN_ONE_GOODS_RE = re.compile(r"(?<!\w)(?:ШАМПОН\w*|[SŠ]AMPON\w*|МИЦЕЛАР\w*|MICELAR\w*)", re.IGNORECASE)
_NEEDLE_RE = re.compile(  # and cannulas: "I.V KANILA 18G (ASTR)" is one 18-gauge cannula, not 18 g
    r"(?<!\w)(?:ИГЛ[АИ]|IGL[AI]|КАНИЛ[АИ]|KANIL[AI]|CANNULAS?)(?!\w)", re.IGNORECASE)
_GAUGE_RE = re.compile(r"(?<![\w.,])\d{2}\s?[GГ](?!\w)", re.IGNORECASE)
# a pack written after the size: "0,5Л Х 2", "100ГР*3"
_PACK_AFTER_RE = re.compile(
    rf"(?<![\d.,])(\d+(?:[.,]\d+)?)\s*({_UNIT_ALTERNATION})\.?\s*[xXхХ*]\s*(\d{{1,2}})(?![\d.,])(?!\s*(?:{_UNIT_ALTERNATION})(?!\w))",
    re.IGNORECASE)


# a spirit's age is not grams: "ХАЈЛАНД ПАРК 15Г ВИСКИ 0.7Л" is 15 years, and
# beside a bottle size no other grams are its size ("ЏОНИ ВОКЕР ... 200Г. 0.7Л")
_SPIRITS_RE = re.compile(
    r"(?<!\w)(?:ВИСКИ|VISKI|WHISKY|WHISKEY|ВОТКА|VODKA|ЏИН|D[ZŽ]IN|GIN|РУМ|RUM|КОЊАК|KONJAK|COGNAC|БРЕНДИ|BRANDY|"
    r"ТЕКИЛА|TEKILA|TEQUILA|ЛИКЕР|LIKER|РАКИЈА|RAKIJA|ЛОЗА|LOZA|"
    # brands Ramstore lists without the word ("ЧИВАС РЕГАЛ 12 Г 0,7Л"), or an abv
    r"ЧИВАС|CHIVAS|БАЛАНТАЈН\w*|BALLANTINE\w*|ХАВАНА|HAVANA|ГЛЕН\w+|GLEN\w+|ЏЕМСОН|JAMESON|МАКАЛАН|MACALLAN|"
    r"ЏОНИ|JOHNNIE|ТАЛАМОР|TULLAMORE|БУШМИЛС|BUSHMILLS|[34]\d(?:[.,]\d)?\s?%)(?!\w)", re.IGNORECASE)
_BOTTLE_LITRES_RE = re.compile(r"(?<![\w.,])\d?[.,]?\d+\s?(?:Л|L|ЛИТ|ЛТ)\.?(?!\w)", re.IGNORECASE)
_SPIRIT_GRAMS_RE = re.compile(r"(?<![\w.,])\d+\s?(?:Г|G|ГОД|GOD)\.?(?!\w)", re.IGNORECASE)
# hours of protection on a deodorant or cream: "ROLL-ON 96H 50ML" is one
# 50 ml roll-on, not 96 of them (Spar's "6H0.5L" for 6 x 0.5 l is untouched)
_HOURS_RE = re.compile(r"(?<![\w.,])(?:24|48|72|96|120)\s?(?:H|Ч|ЧАСА|HRS?)(?!\w)", re.IGNORECASE)


# Chains type litres with "МЛ": "ВИНО ... 0.75МЛ", "JOGURT 1.45ML", "NILA 0.9ML"
# are 750 ml, 1.45 l, 900 ml (user, 2026-11-13). Only on drinks, dairy,
# detergents and softeners, at most two decimals ("1.250МЛ" already reads as
# 1250 ml): pharmacy drops, a 4.9 ml lip balm and vapes really are millilitres.
_LITRE_GOODS_RE = re.compile(
    r"(?<!\w)(?:ВИН[ОА]|VINO|ПИВО|PIVO|ВОДА|VODA|СОК|SOK|ЧАЈ|ЧAJ|[CČ]AJ|ВОДКА|VODKA|ЏИН|GIN|ВИСКИ|VISKI|WHISKY|ЛИКЕР|LIKER|УЗО|OUZO"
    r"|РАКИЈА|RAKIJA|ПРОСЕКО|PROSEKO|ПЕНЛИВО|PENLIVO|КОЛА|KOLA|СОДА|SODA|ЛИМЕНКА|LIMENKA|ЕЛИКСИР|ELIKSIR|ПИЈАЛОК|PIJALOK"
    r"|ГАЗИРАН\w*|GAZIRAN\w*|КАБЕРНЕ|KABERNE\w*|СОВИЊОН|SOVI[WЊ]ON|ШАРДОНЕ|ШARDONE|[SŠ]ARDONE|МЕРЛО|MERLO\w*|СМУТ|МЕРИКС|MERIKS"
    r"|ЈОГУРТ|JOGURT|МЛЕКО|MLEKO|ДЕТЕРГЕНТ\w*|DETERGENT\w*|DETER|ДЕТ|DET|ОМЕКНУВАЧ|OMEKNUVA[CČЧ])(?!\w)", re.IGNORECASE)
_ML_AS_LITRES_RE = re.compile(r"(?<![\d.,])([0-4][.,]\d{1,2})\s?(?:МЛ|ML)\.?(?!\w)", re.IGNORECASE)
# Ramstore glues "N/1" to the size: "КИФЛИЧКИ 6/1240Г" is 6/1 240 g (89 den),
# "ТАБЛЕТИ 33/1627ГР" 33/1 627 g (user, 2026-11-13). Only a 4-digit number
# starting with 1 after "/" ("6/155ML" and "6/120МЛ" are real sizes).
_GLUED_PACK_RE = re.compile(r"(?<![\d.,])(\d{1,3})/1(\d{3})(?=\s*(?:ГР|Г|GR|G|МЛ|ML)(?!\w))", re.IGNORECASE)
# dm types "2*38Г" as "2“38Г": a quote between a count and a weight/volume
# is the pack sign (inches like 16" 9155 have no unit after them)
_QUOTE_PACK_RE = re.compile(r"(?<![\d.,/])(\d{1,2})\s?[“”\"](?=\d+(?:[.,]\d+)?\s?(?:КГ|ГР|Г|KG|GR|G|МЛ|ML|Л|L)\.?(?!\w))", re.IGNORECASE)


# A shade number is not grams (brand review 2026-12-21): Spar's "LAK ZA NOKTI
# 04 GR", "07 GR" and "BR.60 GR" are nail-polish shades 04, 07 and 60. On
# shade goods only: a number with a leading zero or after БР./BR. before ГР.
_SHADE_GOODS_RE = re.compile(
    r"(?<!\w)(?:ЛАК\s+ЗА\s+НОКТИ|LAK\s+ZA\s+NOKTI|КАРМИН\w*|KARMIN\w*|БОЈА\s+ЗА\s+КОСА|BOJA\s+ZA\s+KOSU?|МОЛИВ\s+ЗА|MOLIV\s+ZA)(?!\w)",
    re.IGNORECASE)
_SHADE_NUMBER_RE = re.compile(r"(?<![\w.,])(?:(?:БР|BR)\.?\s?\d{1,3}|0\d)\s?(?:ГР|Г|GR|G)\.?(?!\w)", re.IGNORECASE)


def _not_sizes(raw_string: str) -> str:
    if _SHADE_GOODS_RE.search(raw_string):
        raw_string = _SHADE_NUMBER_RE.sub(" ", raw_string)
    raw_string = _GLUED_PACK_RE.sub(r"\1/1 \2", raw_string)
    raw_string = _QUOTE_PACK_RE.sub(r"\1x", raw_string)
    if _LITRE_GOODS_RE.search(raw_string):
        raw_string = _ML_AS_LITRES_RE.sub(r"\1Л", raw_string)
    if _SPIRITS_RE.search(raw_string) and _BOTTLE_LITRES_RE.search(raw_string):
        raw_string = _SPIRIT_GRAMS_RE.sub(" ", raw_string)
    raw_string = _HOURS_RE.sub(" ", raw_string)
    if _BRANDY_RE.search(raw_string):
        raw_string = _STAR_RATING_RE.sub("", raw_string)
    if _N_IN_ONE_GOODS_RE.search(raw_string):
        raw_string = _N_IN_ONE_RE.sub(r"\1ВО1", raw_string)
    if _NEEDLE_RE.search(raw_string):
        raw_string = _GAUGE_RE.sub(" ", raw_string)
    return raw_string


# Waste, freezer and food bags are counted, never measured (user decision
# 2026-11-12): "KESE ZA \\UBRE 35L 30/1" is 30 bags; the litres, the kg a
# freezer bag holds, its cm dimensions and microns stay in the name as the
# variant. With no count printed the volume stays the size: a NULL size
# would switch off gold's size guard and merge a 35 l bag with a 120 l one.
_BAG_RE = re.compile(r"(?<!\w)(?:ВРЕЌ\w*|ВРЕК\w*|[КЌ]ЕС[ЕИА]|КЕИ|KES[EIA]|VRE[\]ĆC]\w*)(?!\w)", re.IGNORECASE)  # Ramstore's "КЕИ", "ЌЕСИ"
_BAG_USE_RE = re.compile(  # what the bag is for; not "ЗАМРЗНАТ" (frozen food sold in a КЕСА)
    r"(?:ОТПАД|ОДПАД|ФРИЖИДЕР|ЛЕНТА|LENTA|ЃУБРЕ|ГУБРЕ|\\UBRE|ĐUBRE|DJUBRE|OTPAD|СМЕТ|ЗАМРЗНУВ\w*|ZAMRZNUV\w*|(?:ЗА|ZA)\s+(?:ХРАНА|HRANA))",
    re.IGNORECASE)
_BAG_LITRES = r"\d+(?:[.,]\d+)?\s?(?:ЛИТ|ЛТ|Л|L)\.?"
# the count beside the litres: "35Л/15", "60Л/15К.", "120Л.10 ПАРЧИЊА", "120л/8/25" (8 bags),
# "30*35L" and "35/35L" (30 and 35 bags)
_BAG_COUNT_AFTER_RE = re.compile(rf"({_BAG_LITRES})(?:\s?/\s?|(?<=\.))(\d{{1,3}})(?!\d)", re.IGNORECASE)
_BAG_COUNT_BEFORE_RE = re.compile(rf"(?<![\d.,])(\d{{1,3}})\s?[*/]\s?(?={_BAG_LITRES}(?!\w))", re.IGNORECASE)
_BAG_COUNT_WORD_RE = re.compile(
    r"(?<![\w.,])(\d{1,3})\s?(?:ПАРЧ\w*|ПАЧИЊ\w*|ПАР|PAR|PAK|PCS|ПЦС|КОМ|KOM|К)\.?(?![^\W\d_])", re.IGNORECASE)
_BAG_MEASURE_RE = re.compile(
    rf"{_BAG_LITRES}(?!\w)|\d+(?:[.,]\d+)?\s?(?:КГ|KG|МИК(?:РОН\w*)?|MIK(?:RON\w*)?)\.?(?!\w)"
    r"|(?<![\d.,])[2-9]\d{1,2}\s?[xXхХ*]\s?[2-9]\d{1,2}(?![\d.,])\.?(?:\s?(?:СМ|CM|ЦМ|SM)(?!\w))?|\d+/\d+/\d+",
    re.IGNORECASE)


def _bag_count(raw_string: str) -> "ParsedSize | None":
    rest = _BAG_COUNT_AFTER_RE.sub(r"\1 \2 ПАР ", raw_string)
    rest = _BAG_COUNT_BEFORE_RE.sub(r"\1 ПАР ", rest)
    rest = _BAG_COUNT_WORD_RE.sub(r"\1 ПАР ", rest)
    rest = _BAG_MEASURE_RE.sub(" ", rest)
    rest = re.sub(r"(?<!\w)(?:СМ|CM|ЦМ|SM)(?!\w)", " ", rest, flags=re.IGNORECASE)
    size = _parse_size(rest)
    if not size or size.unit != "count":
        return None
    return ParsedSize(value=size.value * (size.package_count or 1), unit="count", unit_type="count")


def bag_litres(raw_string: str) -> float | None:
    """A rubbish/freezer bag's litres ("35Л", "20ЛИТ"), None for anything
    else. A bag's size is its piece count, so the litres live only in the
    name; gold's size guard adds them (build_gold_products._size_key) so a
    20 l and a 35 l bag of 30 never merge."""
    if not (_BAG_RE.search(raw_string) and _BAG_USE_RE.search(raw_string)):
        return None
    m = re.search(_BAG_LITRES + r"(?!\w)", raw_string, re.IGNORECASE)
    return float(re.match(r"[\d.,]+", m.group(0)).group(0).replace(",", ".")) if m else None


def needle_gauge(raw_string: str) -> int | None:
    """A needle's or cannula's gauge ("22G", "18 G"), None for anything else.
    It isn't a size, but a 20G and a 22G box of 100 are different products,
    so gold's size guard adds it (build_gold_products._size_key)."""
    m = _GAUGE_RE.search(raw_string) if _NEEDLE_RE.search(raw_string) else None
    return int(m.group(0)[:2]) if m else None


# Olives: "161-180" is the calibre (olives per kg), never a size, and the
# chains sell them loose by the kg (user, 2026-11-13): "ЛАТРОВАЛИС ... 161-180
# КГ", "... 161-180КГ" (not 180 kg), "ЕЛИТА 161-180 РЕФ.", Spar's "7/1 KISI"
# (a bucket note; priced per kg) and a bare "МАСЛИНКИ КАЛАМАТА 141-160" are
# 1 kg. A real pack size still wins ("ТОП ... 161-180 500ГФОЛИЈА" is 500 g).
# Not a dish for olives ("ЗДЕЛА ЗА МАСЛИНКИ 15-60").
_OLIVE_RE = re.compile(r"(?<!ЗА )(?<!ZA )(?<!\w)(?:МАСЛИН\w*|MASLIN\w*)", re.IGNORECASE)
_CALIBRE_RE = re.compile(r"(?<!\d)(?<!\d[.,])\d{2,3}\s*[-–]\s*\d{2,3}(?![\d,])(?!\.\d)")
# a unit glued to the next word once the calibre is gone: "500ГФОЛИЈА", "2KG141-160"
_GLUED_UNIT_RE = re.compile(r"(\d\s*(?:КГ|ГР|Г|KG|GR|G))(?=[А-ЯЀ-ЏA-Z])", re.IGNORECASE)
# "РЕФ."/"REF." is Vero's and Spar's short "РЕФУС" (loose)
_REF_RE = re.compile(r"(?<!\w)(?:РЕФ|REF)\.?(?!\w)", re.IGNORECASE)


def strip_calibre(text: str) -> str:
    """A listing or name without the ranges that aren't sizes: an olive's
    calibre, a fish's or cheese piece's weight (other text unchanged)."""
    if _OLIVE_RE.search(text):
        text = _CALIBRE_RE.sub(" ", text)
    if _PIECE_WEIGHT_GOODS_RE.search(text):
        text = _PIECE_RANGE_RE.sub(lambda m: " " if int(m.group(1)) < int(m.group(2)) else m.group(0), text)
    return text


def _olive_size(raw_string: str) -> "ParsedSize | None":
    text = _GLUED_UNIT_RE.sub(r"\1 ", _REF_RE.sub(" РЕФУС ", strip_calibre(raw_string)))
    size = _parse_size_plain(text)
    if size and size.unit_type == "weight":
        return size
    return ParsedSize(1000.0, "g", "weight", None, None)


# Fish, seafood, cured meat and cheese cut from a wheel: "150-250гр" is one
# piece's weight and the goods are sold by the kg (user, 2026-11-13): "RIBA
# OSLIЧ Adrijus 150gr-250gr 1/1", "ПАСТРМКА 250-350 ГР.", "ЕДАМ 250-300 ГР."
# are 1 kg. A size printed beside the range still wins ("ОСЛИЧ 150-250гр.
# 1кгр" is 1 kg, "КАШКАВАЛ 300-500Г" alone is 1 kg too).
_PIECE_WEIGHT_GOODS_RE = re.compile(
    r"(?<!\w)(?:РИБ[АИ]|RIB[AI]|ОСЛИЧ\w*|OSLI[ЧCČ\]]\w*|ХЕК|HEK|СКУШ\w*|SKU[SŠШ]\w*|ПАСТРМК\w*|PASTRMK\w*|ОКТОПОД\w*|OKTOPOD\w*"
    r"|ЛОСОС\w*|LOSOS\w*|ЛИГНИ\w*|LIGNI\w*|ПРШУТ\w*|PR[ШSŠ]UT\w*|КАШКАВАЛ\w*|KA[ШSŠ]KAVAL\w*|ЕДАМ|EDAM|ГАУДА|GAUDA)(?!\w)",
    re.IGNORECASE)
_PIECE_RANGE_RE = re.compile(
    r"(?<![\d.,])(\d{2,4})\s*(?:ГР|Г|GR|G)?\.?\s*[-–]\s*(\d{2,4})\s*(?:ГР|Г|GR|G)\.?(?!\w)", re.IGNORECASE)


def _piece_range(raw_string: str) -> "re.Match | None":
    m = _PIECE_RANGE_RE.search(raw_string)
    return m if m and int(m.group(1)) < int(m.group(2)) and _PIECE_WEIGHT_GOODS_RE.search(raw_string) else None


def _by_weight_size(raw_string: str) -> "ParsedSize | None":
    size = _parse_size_plain(_PIECE_RANGE_RE.sub(" ", raw_string))
    if size and size.unit_type == "weight":
        return size
    return ParsedSize(1000.0, "g", "weight", None, None)


# Viola sells single pieces out of a box and marks them "(x1)" or "(x1 lenta)":
# "TYLOL HOT granuli (x1) /12" is one sachet at 22 den, not the 12-sachet box
# (brand review 2026-12-21: Effecol 57 vs 565, ESI Cranberry 41 vs 736 den).
# One piece, so the gold size guard keeps it out of the box's product.
# Also "(x1kesa)", "(x1 tabl)", "(x1 caps)" and a bare "x1 lenta" / "x1 viala"
# (2026-12-22: FEROZOMAL kesi x30 (x1kesa) at 22 den had joined the 587-den box).
_SINGLE_PIECE_RE = re.compile(
    r"\(\s*x\s?1(?![\d.,])\s*(?:[a-zа-ш]+\.?)?\s*\)"
    r"|(?<![\w.,])x\s?1\s?(?:lent[ae]|kes[ai]|kesick[ai]|viala|ampul[ae]|pelena)(?!\w)",
    re.IGNORECASE)


def parse_size(raw_string: str) -> ParsedSize | None:
    if _SINGLE_PIECE_RE.search(raw_string):
        return ParsedSize(value=1.0, unit="count", unit_type="count")
    if _OLIVE_RE.search(raw_string) and _CALIBRE_RE.search(raw_string):
        return _olive_size(raw_string)
    if _piece_range(raw_string):
        return _by_weight_size(raw_string)
    return _parse_size_plain(raw_string)


def _parse_size_plain(raw_string: str) -> ParsedSize | None:
    raw_string = _not_sizes(raw_string)
    if _BAG_RE.search(raw_string) and _BAG_USE_RE.search(raw_string):
        if size := _bag_count(raw_string):
            return size
    size = _bonus_total(_pack_after(_parse_size(raw_string), raw_string), raw_string)
    return _checked_size(size, raw_string) or _fallback_size(raw_string)


# A bonus pack's size is the total (user decision 2026-11-12): "ПУКАНКИ 200ГР+40ГР"
# is 240 g, "ЕМСАЛ 750МЛ+250МЛ" 1000 ml, "САЛАМА 800Г + 200Г ГРАТИС" 1000 g.
# Only a plain A+B in one unit where the extra is no bigger than the first
# part: "500мл + 500мл ГРАТИС" is 1000 ml, "СЕТ ЧИПС 140гр+28гр" 168 g; a set
# whose second part is bigger is different things ("СЕТ 90МЛ+100МЛ Ш.Г",
# "КАФЕ СЕТ 100ГР+200ГР") and keeps its first size, as do "3Х75Г+20Г+ЧИНИЈА"
# and "0.7Л +2Х50МЛ" miniatures.
_BONUS_TOTAL_UNITS = {"г": ("g", 1), "гр": ("g", 1), "g": ("g", 1), "gr": ("g", 1), "кг": ("g", 1000), "kg": ("g", 1000),
                "мл": ("ml", 1), "ml": ("ml", 1), "л": ("ml", 1000), "l": ("ml", 1000)}
_BONUS_TOTAL_RE = re.compile(
    r"(?<![\w.,/x×хXХ*+])(?<!\+\s)(\d+(?:[.,]\d+)?)\s*(кг|kg|гр|gr|г|g|мл|ml|л|l)?\.?\s*\+\s*"
    r"(\d+(?:[.,]\d+)?)\s*(кг|kg|гр|gr|г|g|мл|ml|л|l)\.?(?![\w+])(?!\s*\+)", re.IGNORECASE)
# containers and appliances: the numbers are capacities of two items
# ("КУТИЈА ФРИГО ПЛУС 0.9Л+0.5Л", "BOKAL ELEKTRIЧEN 1.8L+1.2L")
# an age or SPF mark right before a "55+50МЛ" (_BONUS_RE)
_AGE_MARK_RE = re.compile(r"(?:БРЧК\w*|ГОДИН\w*|SPF|СПФ|ЗФ|AGE)\.?\s*$", re.IGNORECASE)
# different things beside a "104+100г" (_BONUS_RE): chocolate boxes, glasses
_OLD_BONUS_SET_RE = re.compile(r"БОНБОНИЕР|БОНБОЊЕР|(?<!\w)(?:ЧАШ|ČAŠ)", re.IGNORECASE)
_BONUS_SET_RE = re.compile(
    r"(?<!\w)(?:БОНБОНИЕР\w*|БОНБОЊЕР\w*|БОЈА\s+ЗА\s+КОСА|ЕДП|ЕДТ|EDP|EDT|ЧИНИЈ\w*|ЧАШ\w*|ČAŠ\w*|КУТИ\w*|KUTI\w*|FRIGO|ФРИГО|ФРЕСКО|FRESKO"
    r"|BOKAL\w*|БОКАЛ\w*|TEGL\w*|ТЕГЛ\w*)(?!\w)", re.IGNORECASE)


def _bonus_total(size: "ParsedSize | None", raw_string: str) -> "ParsedSize | None":
    if not size or size.package_count or size.unit == "count" or _BONUS_SET_RE.search(raw_string):
        return size
    ms = list(_BONUS_TOTAL_RE.finditer(raw_string))
    if len(ms) != 1:
        return size
    m = ms[0]
    b_unit, b_mult = _BONUS_TOTAL_UNITS[m.group(4).lower()]
    a_unit, a_mult = _BONUS_TOTAL_UNITS[m.group(2).lower()] if m.group(2) else (b_unit, b_mult)
    # "SPF 50+ 50МЛ", "РЕТИНОЛ 50+ 50МЛ": a unitless "50+" glued to its plus is a
    # rating or an age, not a first part
    if not m.group(2) and re.match(r"\+\s", raw_string[m.end(1):]):
        return size
    a, b = _to_float(m.group(1)) * a_mult, _to_float(m.group(3)) * b_mult
    if a_unit != b_unit or b_unit != size.unit or abs(a - size.value) > 1e-6 or not 0 < b <= a:
        return size
    return ParsedSize(a + b, size.unit, size.unit_type, None, b)


# Read only when nothing else parsed:
# - "ВЛОШКИ БОНИ 10п", "ВЛАЖНА ТОАЛ.ХАРТИЈА 60П": a number with a lone П is pieces
# - "МОНСТЕР 500М", "ФРОШ ... 500М": a cut-off "мл" at the end, common volumes
#   only ("ЦЦМ-500М" is a model, a battery's "12М" its months)
# - "БАТЕРИИ ДУРАЦЕЛ ... ААА К4": a battery pack of 4
# not "П&Г" (P&G), not after "/" or "+" ("35/381П" socks, "4+2П" blades)
_LONE_P_COUNT_RE = re.compile(r"(?<![\w.,/+])(\d{1,3})\s?П\.?(?![\w&])", re.IGNORECASE)
# a liquid detergent's "35П" is washes, not pieces
_WASHES_RE = re.compile(r"(?<!\w)(?:ТЕЧЕН|ТЕЧНОСТ|TE[CČ]EN|GEL|ГЕЛ)(?!\w)", re.IGNORECASE)
# sold by the metre: "ТЕО СТРЕЧ ФОЛИЈА 200М"; clothing: "БОКСЕРКИ 1000 М"
_METRE_GOODS_RE = re.compile(r"(?<!\w)(?:ФОЛИЈ\w*|FOLIJ\w*|КОНЕЦ\w*|ЛЕНТ[АИ]|КАБЕЛ\w*|ЦРЕВО|БОКСЕРК\w*|ЧОРАП\w*)(?!\w)", re.IGNORECASE)
_CUT_ML_RE = re.compile(r"(?<![\w.,\-])(\d{3,4})\s?М\.?\s*$", re.IGNORECASE)
_CUT_ML_VOLUMES = {200, 250, 300, 330, 350, 400, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000}
_BATTERY_RE = re.compile(r"(?<!\w)(?:БАТЕРИ\w*|BATERI\w*)", re.IGNORECASE)
_BATTERY_PACK_RE = re.compile(r"(?<!\w)[КK]\s?(\d{1,2})(?!\w)")


def _fallback_size(raw_string: str) -> "ParsedSize | None":
    if (m := _LONE_P_COUNT_RE.search(raw_string)) and not _WASHES_RE.search(raw_string):
        return ParsedSize(value=float(m.group(1)), unit="count", unit_type="count", package_count=None)
    if ((m := _CUT_ML_RE.search(raw_string)) and int(m.group(1)) in _CUT_ML_VOLUMES
            and not _METRE_GOODS_RE.search(raw_string)):
        return ParsedSize(value=float(m.group(1)), unit="ml", unit_type="volume", package_count=None)
    if _BATTERY_RE.search(raw_string) and (m := _BATTERY_PACK_RE.search(raw_string)):
        return ParsedSize(value=float(m.group(1)), unit="count", unit_type="count", package_count=None)
    return None


def _pack_after(size: "ParsedSize | None", raw_string: str) -> "ParsedSize | None":
    if not size or size.package_count or size.unit == "count":
        return size
    m = _PACK_AFTER_RE.search(raw_string)
    if m and int(m.group(3)) > 1:
        one = _parse_size(m.group(1) + m.group(2))
        if one and one.unit == size.unit and abs(one.value - size.value) < 1e-6:
            return ParsedSize(size.value, size.unit, size.unit_type, int(m.group(3)))
    return size


def _checked_size(size: "ParsedSize | None", raw_string: str) -> ParsedSize | None:
    if size and size.unit == "ml" and _EGGS_RE.search(raw_string):
        # drop the size class, keep the count: "ЈАЈЦА 10/1 Л" -> "ЈАЈЦА 10/1"
        size = _parse_size(_EGG_CLASS_RE.sub(" ", raw_string))
        return None if size and size.unit == "ml" else _weight_beside_pack(size, raw_string)
    if _implausible(size, raw_string):
        # read the rest without the litres: "BRISAЧI PERFEKS 1/1 3sl 150L" is 1 piece
        size = _parse_size(_LITRES_RE.sub(" ", raw_string))
        return None if _implausible(size, raw_string) else _weight_beside_pack(size, raw_string)
    return _weight_beside_pack(size, raw_string)


# "N/1" beside a weight (user decision 2026-11-12, from a sample of the 968
# such rows): liquids are per piece ("ФАНТА 330мл 6/1"), so are sachets and
# cans ("ВИНОБРАН 10г 5/1", "ТУНА 170Г 3/1"); bread, tortillas, pita, taco
# shells and tea print the pack's total ("ТОРТИЉА 6/1 360ГР" is 6 x 60 g,
# "ЧАЈ ФРАНК 20/1 20Г" 20 x 1 g); any other grams with N >= 12 is a carton
# quantity on one item ("КОЛБАС ЗЛАТИБОРАЦ 100Г 15/1", "ЏАМБО ЕНЕРЏИ МИКС 75ГР 24/1")
_TOTAL_WEIGHT_GOODS_RE = re.compile(
    r"(?<!\w)(?:ТОРТИЉ\w*|TORTIL\w*|ТОСТ|TOST|ЛЕБ|LEB|ЛЕПЧИЊ\w*|LEP[CČ]IN\w*|ПИТ[АИ]|PIT[AI]|ШКОЛКИ|[SŠ]KOLKI|ЧАЈ|[CČ]AJ|"
    r"ЗЕМИЧК\w*|КИФЛ\w*|KIFL\w*|КРОАСАН\w*|KROASAN\w*|ЛЕПИЊ\w*|ЛАЈБИЦ\w*|КРОФН\w*|МАФИН\w*|ЕКЛЕР\w*|РОЛАТ\w*|"
    # a multipack prints its total ("МАРС СЛАДОЛЕД БАР МУЛТИПАК 6/1 240 ГР"
    # is 6 x 40 g), so do Halej cakes ("ХАЛЕЈ ... 240ГР 8/1", 8 x 30 g)
    # PEZ refills: "ПЕЗ 51гр РЕФИЛ 6/1" is 6 x 8.5 g (Stokomak: "51гр.(6х8,5гр)")
    r"МУЛТИПАК|MULTIPAK|ХАЛЕЈ|HALEJ|ПЕЗ|PEZ)(?!\w)",
    re.IGNORECASE)
_TIMES_RE = re.compile(r"\d\s*[xXхХ*]\s*\d")
# a box of capsules prints one capsule's weight ("КАПСУЛИ САВЕКС 19гр 18/1"
# is 269 ден, a box of 18; "ДОЛЧЕ ГУСТО ... 16/1 16ГР" 489 ден)
_CAPSULES_RE = re.compile(r"(?<!\w)(?:КАПСУЛ\w*|KAPSUL\w*|CAPSUL\w*|ДОЛЧЕ\s?ГУСТО|DOLCE\s?GUSTO)", re.IGNORECASE)
CARTON_MIN = 12


# baking sachets with "N+M ГРАТИС" or "N/1" print either one sachet ("ВАНИЛИН ШЕЌЕР
# 10GR 6+1") or the box total ("ВАНИЛА ДР ЕТКЕР 70гр 6+1ГРАТИС" is 7 x 10 g,
# user 2026-11-13; "ПЕЦИВО 84гр 6+1" 7 x 12 g, "ПУДИНГ 3+1 152Г" 4 x 38 g):
# a total is one that splits evenly into a sachet's usual weight. Pudding
# cups (Ерман 100Г 2+2, 20 ден each) don't split into a powder sachet's 35-50 g
_SACHET_GOODS = (
    (re.compile(r"(?<!\w)(?:ВАНИЛ\w*|VANIL\w*|ПЕЦИВО|PECIVO|КВАСЕЦ|KVASEC|ЦИМЕТ|CIMET)(?!\w)", re.I), 5, 15),
    (re.compile(r"(?<!\w)(?:ПУДИНГ|PUDING)(?!\w)", re.I), 35, 50),
)


def _sachet_total(size: "ParsedSize", raw_string: str) -> "ParsedSize | None":
    n = size.package_count
    if size.unit != "g" or not n or n < 2:
        return None
    m = _PLUS_PACK_RE.search(raw_string)
    k = _PACK_COUNT_RE.search(raw_string)
    # "6+1" or "4/1" ("KVASEC 28G DR.ETKER 4/1" is 4 x 7 g, "ПУДИНГ 3/1 141Г" 3 x 47 g)
    if not (m and int(m.group(1)) + int(m.group(2)) == n or k and int(k.group(1) or k.group(2)) == n):
        return None
    one = size.value / n
    for goods, lo, hi in _SACHET_GOODS:
        if goods.search(raw_string):
            # pudding first matched as vanilla: "ПУДИНГ ВАНИЛА" is a pudding
            if goods is _SACHET_GOODS[0][0] and _SACHET_GOODS[1][0].search(raw_string):
                continue
            if lo <= one <= hi and abs(one - round(one)) < 1e-6:
                return ParsedSize(value=float(round(one)), unit="g", unit_type=size.unit_type, package_count=n)
            return None
    return None


def _weight_beside_pack(size: "ParsedSize | None", raw_string: str) -> "ParsedSize | None":
    if size and (sachet := _sachet_total(size, raw_string)):
        return sachet
    if not size or size.unit != "g" or not size.package_count or size.package_count < 2 or _TIMES_RE.search(raw_string):
        return size
    m = _PACK_COUNT_RE.search(raw_string)
    if not m or int(m.group(1) or m.group(2)) != size.package_count:
        return size
    n = size.package_count
    if _TOTAL_WEIGHT_GOODS_RE.search(raw_string):
        return ParsedSize(value=round(size.value / n, 3), unit="g", unit_type=size.unit_type, package_count=n)
    if n >= CARTON_MIN and not _CAPSULES_RE.search(raw_string):
        return ParsedSize(value=size.value, unit="g", unit_type=size.unit_type, package_count=None)
    return size


# the brands alone also sell teas, soaps and capsules ("БЕКУТАН ЧАЈ 20
# ПАРЧИЊА 5Г", "BECUTAN 4252 kapsuli"): count those only beside a weight class
_DIAPER_WORD_RE = re.compile(r"(?<!\w)(?:ПЕЛЕН\w*|PELEN\w*|ГАЌИЧК\w*|GAKICK\w*|PANTS|ПЕНТС)(?!\w)", re.IGNORECASE)
_WEIGHT_CLASS_RE = re.compile(r"\d\s*(?:[-–]\s*\d+\s*|\+\s*)(?:КГ|KG)(?!\w)", re.IGNORECASE)


# "PAMPERS PREMIUM MB 7 (64)", "PAM.5/88 PREMIUM JUNIOR": no diaper word, but
# a diaper brand with one of its diaper lines or sizes; never beside a word
# for the brand's other goods (wipes, toilet paper, shampoo, cream)
_DIAPER_BRAND_RE = re.compile(r"(?<!\w)(?:PAMPERS|ПАМПЕРС|PAM\.|PUFIES|ПУФИС|SLEEPY|СЛИПИ|CANBEBE|BABYLINO|БЕЈБИЛИНО|HUGGIES|ХАГИС)",
                              re.IGNORECASE)
_DIAPER_LINE_RE = re.compile(
    r"(?<!\w)(?:PREMIUM|ПРЕМИУМ|VP|ВП|GP|ГП|GPP|MB|AB|АБ|JUNIOR|ЈУНИОР|MAXI|МАКСИ|MIDI|МИДИ|MINI|МИНИ|NEWBORN|"
    r"ЛАРЏ|XL|XXL|DIAPERS|AIR\s?DRY)(?!\w)", re.IGNORECASE)
_NOT_DIAPER_RE = re.compile(
    r"(?<!\w)(?:ВЛАЖН\w*|VLA[ZŽ]N\w*|VL\.|МАРАМ\w*|MARAM\w*|WIPES|ТОАЛЕТН\w*|TOALET\w*|ХАРТИ\w*|ШАМПОН|[SŠ]AMPON|"
    r"КРЕМ\w*|KREM\w*|САПУН|SAPUN|ЧАЈ|SUN|ПАСТА|PASTA|ВАУЧЕР|SPLASH\w*|СПЛЕШ)(?!\w)", re.IGNORECASE)
_DIAPER_WORD_RE_EN = re.compile(r"(?<!\w)DIAPERS(?!\w)", re.IGNORECASE)


def _is_diaper(raw_string: str) -> bool:
    return bool(_DIAPER_WORD_RE.search(raw_string) or _DIAPER_WORD_RE_EN.search(raw_string)
                # "PAM.1 NEW BORN PREM.2-5 kg /50": a diaper brand beside a weight class
                or (_DIAPER_BRAND_RE.search(raw_string) and _WEIGHT_CLASS_RE.search(raw_string))
                or (_DIAPER_WEIGHT_CLASS_RE.search(raw_string) and _WEIGHT_CLASS_RE.search(raw_string))
                or (_DIAPER_BRAND_RE.search(raw_string) and _DIAPER_LINE_RE.search(raw_string)
                    and not _NOT_DIAPER_RE.search(raw_string)))


# baby wipes: "ВЛАЖНИ МАРАМИЦИ СЕНЗИТИВ 3Х80" is 3 packs of 80, no unit
_WIPES_RE = re.compile(r"(?<!\w)(?:МАРАМИЦ\w*|МАРАМЧИЊ\w*|MARAMIC\w*|MARAMC\w*|WIPES|VL\.\s?MAR\w*|(?:ВЛАЖНИ|ВЛ\.)\s?МАРАМ\.?)", re.IGNORECASE)
_WIPES_PACK_RE = re.compile(r"(?<![\d.,])(\d{1,2})\s*[xXхХ*]\s*(\d{2,3})(?![\d.,])(?!\s*(?:ГР?|G|GR|МЛ|ML|КГ|KG|СМ|CM|ЦМ|SM)\b)",
                            re.IGNORECASE)


# the count first: "48/1*3", "48/1x3 (KALV)", "48х3", "15*4" (packs: one digit)
_WIPES_PACK_REV_RE = re.compile(r"(?<![\d.,])(\d{2,3})(?:\s*/\s*1)?\s*[xXхХ*]\s*([2-9])(?![\d.,])")
# "БАДЕМ 56/1 ДУО ПАК" is two packs of 56 (Ramstore prints it "2Х56/1")
_WIPES_MULTI_WORD_RE = re.compile(r"(?<!\w)(?:(ДУО|DUO)|(ТРИО|TRIO))(?:\s?(?:ПАК|PAK|PACK))?(?!\w)", re.IGNORECASE)
# after the count, the packs as a second fraction: "72/1 1/3", "72/1 СЕТ 3/1"
_WIPES_SECOND_PACK_RE = re.compile(r"(?<![\d.,/])(?:1\s*/\s*([2-9])|([2-9])\s*/\s*1)(?![\d.,/])")
_WIPES_COUNT_RE = re.compile(r"(?<![\d.,])(\d{2,3})\s*/\s*1(?![\d.,])|(?<![\d.,])/\s*(\d{2,3})(?![\d.,])")
# "72/1 2+1 ГРАТИС" is three packs, one free; "(SET x 3 vl.mar.) /72"
_WIPES_PROMO_PACK_RE = re.compile(r"(?<![\d.,])([1-5])\s*\+\s*([1-3])(?![\d.,%])|(?<!\w)(?:SET|СЕТ)\s*[xXхХ]\s*([2-9])(?!\d)", re.IGNORECASE)


# wipes as a gift on another product: "ЛЕНТИ ЗА НАДУСНИЦИ 10*2 +2 МАРАМИЦИ"
_WIPES_ADDON_RE = re.compile(r"\+\s*\d*\s*(?:МАРАМ|MARAM)", re.IGNORECASE)


def _wipes_size(raw_string: str) -> "ParsedSize | None":
    if _WIPES_ADDON_RE.search(raw_string):
        return None
    if m := _WIPES_PACK_RE.search(raw_string):
        packs, each = int(m.group(1)), m.group(2)
    elif m := _WIPES_PACK_REV_RE.search(raw_string):
        packs, each = int(m.group(2)), m.group(1)
    elif (m := _WIPES_COUNT_RE.search(raw_string)) and (k := _WIPES_SECOND_PACK_RE.search(raw_string, m.end())):
        packs, each = int(k.group(1) or k.group(2)), m.group(1) or m.group(2)
    # "2+1" only beside "72/1": in "2+1 /180 ПАРЧИЊА" the 180 is the total
    elif (m := _WIPES_COUNT_RE.search(raw_string)) and (k := _WIPES_PROMO_PACK_RE.search(raw_string)) and (m.group(1) or k.group(3)):
        packs, each = (int(k.group(1)) + int(k.group(2)) if k.group(1) else int(k.group(3))), m.group(1) or m.group(2)
    elif (w := _WIPES_MULTI_WORD_RE.search(raw_string)) and (m := _WIPES_COUNT_RE.search(raw_string)):
        packs, each = (2 if w.group(1) else 3), m.group(1) or m.group(2)
    else:
        return None
    return ParsedSize(value=float(each), unit="count", unit_type="count", package_count=packs if packs > 1 else None)


def _parse_size(raw_string: str) -> ParsedSize | None:
    if _is_diaper(raw_string):
        size = _diaper_count(raw_string)
        if size:
            return size
    if _WIPES_RE.search(raw_string) and (size := _wipes_size(raw_string)):
        return size
    raw_string = _LITRE_CODE_RE.sub(" ", raw_string)
    # "СЕТ ЧАШИ ,4/1,540МЛ": the comma separates the pack count from the
    # size, it isn't a decimal (it read 1.54 ml)
    raw_string = _PACK_COMMA_RE.sub(r"\1 ", raw_string)
    raw_string = _fix_ocr_size(raw_string)
    # a notebook's "40Л" is 40 листа (sheets), not 40 litres
    if _STATIONERY_RE.search(raw_string):
        raw_string = _SHEETS_RE.sub(r"\1 ЛИСТА", raw_string)
    raw_string = _SPF_RE.sub(r"\1+ ", raw_string)
    raw_string = _UNIT_RUN_ON_RE.sub(r"\1 ", raw_string)
    m = _MULTIPACK_RE.search(raw_string)
    if m:
        qty, each, unit = m.groups()
        unit_type, to_base = _UNIT_TO_TYPE[unit.upper()]
        return ParsedSize(
            value=_to_float_scaled(each, to_base),
            unit="count" if unit_type == "count" else ("g" if unit_type == "weight" else "ml"),
            unit_type=unit_type,
            package_count=int(_to_float(qty)),
        )

    m = _BONUS_RE.search(raw_string)
    # not a bonus: "3+1ГР(450ГР)" is a pack count (the plain size after it
    # counts); "БРЧКИ 55+50МЛ" an age mark (50 ml); a gin with chocolate
    # boxes "104+100г" different things (no size)
    if m and _AGE_MARK_RE.search(raw_string[max(0, m.start() - 12):m.start()]):
        last, unit = m.group(1).split("+")[-1], m.group(2)
        unit_type, to_base = _UNIT_TO_TYPE[unit.upper()]
        return ParsedSize(
            value=_to_float_scaled(last, to_base),
            unit="count" if unit_type == "count" else ("g" if unit_type == "weight" else "ml"),
            unit_type=unit_type,
        )
    if m and (_OLD_BONUS_SET_RE.search(raw_string)
              or _UNIT_TO_TYPE[m.group(2).upper()][0] == "weight"
              and _to_float_scaled(m.group(1).split("+")[0], _UNIT_TO_TYPE[m.group(2).upper()][1]) < 10):
        m = None
    if m:
        parts, unit = m.groups()
        unit_type, to_base = _UNIT_TO_TYPE[unit.upper()]
        values = [_to_float_scaled(p, to_base) for p in parts.split("+")]
        return ParsedSize(
            value=sum(values),
            unit="count" if unit_type == "count" else ("g" if unit_type == "weight" else "ml"),
            unit_type=unit_type,
            # "500+250МЛ": the free part, when it's one part no bigger than the first
            bonus=values[1] if len(values) == 2 and unit_type != "count" and 0 < values[1] <= values[0] else None,
        )

    m = _PLAIN_RE.search(raw_string)
    if m:
        value, unit = m.groups()
        unit_type, to_base = _UNIT_TO_TYPE[unit.upper()]
        return ParsedSize(
            value=_to_float_scaled(value, to_base),
            unit="count" if unit_type == "count" else ("g" if unit_type == "weight" else "ml"),
            unit_type=unit_type,
            package_count=_promo_pack_count(raw_string) if unit_type != "count" else None,
        )

    # "ДОМАТ ЦРВЕН КГ", "ГАУДА ПАЛАДИН 48% КГ": sold by the kg, priced per
    # kg. Ramstore writes "1КГ" for the same goods (1000 g above), so without
    # this the size guard kept every chain's loose produce apart from
    # Ramstore's (2026-10-09). Only an explicit КГ: a row with no unit at all
    # may be sold by the piece.
    if _BARE_KG_RE.search(raw_string) and not _DIAPER_WEIGHT_CLASS_RE.search(raw_string):
        return ParsedSize(value=1000.0, unit="g", unit_type="weight")

    m = _PACK_COUNT_RE.search(raw_string)
    if m:
        return ParsedSize(value=float(m.group(1) or m.group(2)), unit="count", unit_type="count")

    m = _ONE_OF_N_COUNT_RE.search(raw_string)
    if m and int(m.group(1)) >= 3:
        if _FRACTION_GOODS_RE.search(raw_string):
            # a fraction or a carton note: no count, and no stock code after
            # it read as one ("КАБЕЛ УСБ 1/3 СА/868" is not 868 pieces)
            return None
        return ParsedSize(value=float(m.group(1)), unit="count", unit_type="count")

    n = _refill_count(raw_string)
    if n:
        return ParsedSize(value=float(n), unit="count", unit_type="count")

    n = _dose_count(raw_string)
    if n:
        return ParsedSize(value=float(n), unit="count", unit_type="count")

    m = _CAPSULES_ONE_OF_N_RE.search(raw_string)
    if m:
        return ParsedSize(value=float(m.group(1)), unit="count", unit_type="count")

    m = _BARE_LITRE_RE.search(raw_string) or (_CONTAINER_RE.search(raw_string) and _BARE_LITRE_CONTAINER_RE.search(raw_string))
    if m:
        pack = _BARE_LITRE_PACK_RE.search(raw_string[: m.start()])
        return ParsedSize(value=_to_float_scaled(m.group(1), 1000.0), unit="ml", unit_type="volume",
                          package_count=int(pack.group(1)) if pack else _promo_pack_count(raw_string))

    return _trailing_count(raw_string)


# 2026-11-07, in-scope rows with no size: a bottle or can size with no unit
# is litres. 0.2/0.25/0.33/0.7/0.75 are only ever bottles and cans
# ("АЛЕКСАНДРИЈА 0.75 ЦРВЕНА", "КОКА КОЛА ЛИМЕНКА 0.33"); 0.5/1.5 also
# mean 0.5 kg of cheese or a 1.5 V battery, so they count only beside a
# container word ("ЛЕДЕН ЧАЈ 0.5 ШИШЕ"). Never before a unit of something
# else (В, МГ, МЕТ, М, ММ: "1.5МГ" nicotine, "1.5ММ" is fat %), never a
# dose ("+0,5 mg/ml"). A bare "250" or "500" (g or ml) stays unread.
_NOT_A_UNIT_AFTER = r"(?![\d.,%\x22\x27\u201c\u201d\u2033])(?!\s*[xXхХ*])(?!\s*(?:ММ|М|MM|M|СМ|CM|ЦМ|SM|МГ|MG|МЕТ|MET|В|V)(?!\w))"
_BARE_LITRE_RE = re.compile(rf"(?<![\w.,*/+-])(0[.,](?:2|25|33|7|75)){_NOT_A_UNIT_AFTER}", re.IGNORECASE)
_BARE_LITRE_CONTAINER_RE = re.compile(rf"(?<![\w.,*/+-])(0[.,]5|1[.,]5)(?!\s*/){_NOT_A_UNIT_AFTER}", re.IGNORECASE)
# drink containers only: ПВЦ/ПЕТ also name plastic goods and pet products
_CONTAINER_RE = re.compile(r"(?<!\w)(?:ЛИМЕНКА|LIMENKA|ШИШЕ|СТАКЛО|STAKLO|КЕН)(?!\w)", re.IGNORECASE)
# "СПРАЈТ 6Х 0.33": six cans
_BARE_LITRE_PACK_RE = re.compile(r"(?<![\d.,])(\d{1,2})\s*[xXхХ*]\s*$")
# "КАФЕ ЛАВАЗА ПАСИОН КАПСУЛИ 1/16": 16 capsules
_CAPSULES_ONE_OF_N_RE = re.compile(r"(?:КАПСУЛ\w*|CAPS\w*|KAPS\w*)\.?\s*1\s*/\s*(\d{1,3})(?!\d)", re.IGNORECASE)
