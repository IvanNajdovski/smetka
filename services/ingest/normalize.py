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
}
_UNIT_ALTERNATION = "|".join(sorted(_UNIT_TO_TYPE, key=len, reverse=True))

# "8X15ГР" / "10X8ГР" / "3 Х120МЛ" / "10*70МЛ" — qty, multiply sign (Latin X,
# Cyrillic Х, or *), each-unit amount, unit token
_MULTIPACK_RE = re.compile(
    rf"(\d+(?:[.,]\d+)?)\s*[xXхХ*hH]\s*(\d+(?:[.,]\d+)?)\s*({_UNIT_ALTERNATION})\b",
    re.IGNORECASE,
)
# plain "270ГР" / "75 ГР" / "190ГР." / "16,5 ГР" — not preceded by a "%" run
_PLAIN_RE = re.compile(
    rf"(\d+(?:[.,]\d+)?)\s*({_UNIT_ALTERNATION})\b(?!\s*%)",
    re.IGNORECASE,
)
# SPEC.md's "76/1" / "8/1" pack-count notation — count of 1-unit items
_PACK_COUNT_RE = re.compile(r"(\d+)\s*/\s*1\b")

# bare percentage, no marker required — real data shows the "%АЛК"/"%VOL"
# marker is inconsistent (~half the real alcoholic-drink samples checked had
# none: "РАКИЈА ЧАРДАК ЛОЗ.40% 1Л", "БОТАНИСТ ЏИН 46% 0.7Л", "ВОДКА ВИГОР 1Л
# 37.5%"), so parse_alcohol_pct gates on an alcohol-category keyword
# elsewhere in the string instead (see _ALCOHOL_KEYWORDS) rather than
# requiring the number itself to be marked — that's what distinguishes it
# from a fat-content "%" like "БИТОЛСКО МЛЕКО 2.8% 1л"
_PCT_RE = re.compile(r"(\d+(?:[.,]\d+)?)\s*%")
_ALCOHOL_KEYWORDS = re.compile(
    r"\b(?:ВИСКИ|ВОДКА|ЏИН|РАКИЈА|ВИНО|ПИВО|ЛИКЕР|РУМ|УЗО|КОЊАК|БУРБОН|"
    r"ТЕКИЛА|ВЕРМУТ|ШАМПАЊ|ПРОСЕКО|АЛКОХОЛ)",
    re.IGNORECASE,
)


@dataclass
class ParsedSize:
    value: float  # per-unit size — see module docstring on multipacks
    unit: str  # "g" | "ml" | "count" — matches products.sizeUnit
    unit_type: str  # "weight" | "volume" | "count" — matches ProductUnitTypeEnum
    package_count: int | None = None  # e.g. 8 for "8X15ГР" — None means not a multipack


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
_THOUSANDS_GROUPED_RE = re.compile(r"^\d{1,3}\.\d{3}$")


def _to_float_scaled(value_str: str, to_base: float) -> float:
    if to_base == 1.0 and _THOUSANDS_GROUPED_RE.match(value_str):
        return float(value_str.replace(".", ""))
    return _to_float(value_str) * to_base


# "1,5Л 5+1 ГРАТИС" (six bottles) and "0,75Л 1/6" (a six-pack) — a pack of
# the plain size, not the single bottle; without this the gold size guard
# let the 6-pack join the single (2026-09-30: Maja, Izvorska)
_PLUS_PACK_RE = re.compile(r"(?<![\d.,/])(\d{1,2})\s*\+\s*(\d{1,2})(?![\d%])")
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


def parse_size(raw_string: str) -> ParsedSize | None:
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

    m = _PACK_COUNT_RE.search(raw_string)
    if m:
        return ParsedSize(value=float(m.group(1)), unit="count", unit_type="count")

    return None


def parse_alcohol_pct(raw_string: str) -> float | None:
    if not _ALCOHOL_KEYWORDS.search(raw_string):
        return None
    m = _PCT_RE.search(raw_string)
    return _to_float(m.group(1)) if m else None
