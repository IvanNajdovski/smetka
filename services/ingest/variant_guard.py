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
from collections import defaultdict
from typing import Callable, Sequence

_CYR = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "з": "z", "и": "i", "ј": "j", "к": "k",
    "л": "l", "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f",
    "х": "h", "ц": "c", "ч": "c", "ш": "s", "ж": "z", "ѓ": "g", "ќ": "k", "ѕ": "z", "љ": "l", "њ": "n",
    "џ": "d",
}
# Spar's stand-ins for letters ASCII lacks: w for њ, q for љ
_LATIN = {"w": "n", "q": "l"}


def fold(text: str) -> str:
    return "".join(_CYR.get(ch, _LATIN.get(ch, ch)) for ch in text.lower())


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
    "flavor": [("ананас",), ("банан",), ("јагод",), ("малин",), ("капин",), ("јаболк",), ("портокал",),
               ("лимон",), ("праск",), ("боровин",), ("цреш", "вишн"), ("кајсиј",), ("манго",), ("киви",), ("грозј",),
               ("слив",), ("чоко",), ("бадем",), ("лешник",),
               ("пиперк", "паприк"), ("кечап",), ("кромид",), ("сирењ",), ("билк", "тревк"), ("домат",),
               ("ким",), ("лук",), ("оригано",), ("барбек",), ("печурк", "шампињон"),
               ("лаванд",), ("камилиц",), ("орхид",), ("бамбус",), ("алое",), ("јасмин",)],
    "chocolate-type": [("темн",), ("млеч", "млек")],
    "color": [("црвен",), ("црн", "црна", "црно", "црни"), ("бел", "бела", "бело", "бели"), ("зелен",),
              ("жолт",), ("син", "сина", "сино", "сини"), ("розев",)],
    "meat": [("пилеш", "пилешк", "пил"), ("телеш",), ("свинск", "свињск"), ("говедск", "говед"),
             ("јагнеш",), ("ќурк",)],
    "oil": [("сончоглед",), ("маслинов",), ("репичин",), ("кокос",)],
    "carbonation": [("негазир",), ("газир",)],
    # Life vs Family (Nektar): two product lines of one maker whose text is
    # the only evidence when the brand column is empty. Only lines seen
    # conflicting in real data go here; the brand-line rule covers the rest.
    "product-line": [("лајф", "life"), ("фемили", "фамили", "family")],
}

GROUPS: dict[str, list[tuple[str, ...]]] = {
    g: [tuple(fold(s) for s in member) for member in members] for g, members in _RAW_GROUPS.items()
}


def variant_members(raw: str) -> dict[str, frozenset[int]]:
    """group -> indices of the members the listing names."""
    toks = tokens(raw)
    out: dict[str, frozenset[int]] = {}
    for g, members in GROUPS.items():
        hit = frozenset(i for i, stems in enumerate(members) if any(_stem_match(t, s) for t in toks for s in stems))
        if hit:
            out[g] = hit
    return out


def _conflicts(a: dict[str, frozenset[int]], b: dict[str, frozenset[int]]) -> list[str]:
    return [g for g in a.keys() & b.keys() if a[g] - b[g] and b[g] - a[g]]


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


def normalize_name(name: str | None) -> str:
    return re.sub(r"[^0-9a-z]", "", fold(name or ""))


def is_maker_level(brand_names: Sequence[str | None], manufacturer_names: Sequence[str | None]) -> bool:
    """A brand is the maker's own when its name (either script) equals the
    manufacturer's name. See build_gold_products.load_brand_families()."""
    b = {normalize_name(n) for n in brand_names if n}
    m = {normalize_name(n) for n in manufacturer_names if n}
    return bool((b - {""}) & (m - {""}))


def brand_lines_conflict(brand_ids: Sequence[str | None], maker_level: Callable[[str], bool]) -> bool:
    """Different resolved brands in one family are fine only while at most
    one of them is a product line: maker + line (Бако + Супремо) joins, line
    + line (Лајф + Фемили) doesn't. Brand ids of different families are the
    caller's concern."""
    lines = {b for b in brand_ids if b and not maker_level(b)}
    return len(lines) > 1
