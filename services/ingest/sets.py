"""Set listings: two or more different products sold as one item.

set_kind(raw) reads a listing's raw text and returns:
- "gift":   one product plus free extras or an accessory ("НУТРИНО ПИРЕ
            3Х180ГР+ПОДАРОК ТЕГЛИЧКА", "АРОКСОЛ АПАРАТ+РЕФИЛ ГРАТИС",
            a perfume with a glass or a pouch);
- "bundle": several paid products in one price ("ТИКВЕШ СЕТ СМЕДЕРЕВКА
            2X1Л + КОЖУВЧАНКА 2X1.5Л", "ЛА РИВЕ СЕТ ЕДП 90МЛ+ГЕЛ");
- None:     everything else, including bonus packs ("500МЛ+250МЛ ГРАТИС",
            normalize.parse_size's .bonus), N+1 multipacks ("6+1 ГРАТИС"),
            the same item repeated ("ЛЕНОР 1Л+ЛЕНОР 1Л") and flavour combos
            with no set word or second size ("ПЕЧУРКИ+ПАВЛАКА", "K2 + D3").

A set never merges with the plain product (build_gold_products._fits_existing);
gift and bundle may merge with each other, since chains print the same set
differently. Bundles stay out of per-unit price checks: their size is only
one of the products. set_values.py writes silver/gold set_kind daily.

A set word with nothing to split ("ИДЦ СЕТ РОУЗ", "СЕТ КОФА СО ЏОГЕР") is
left as None: nearly all are one item sold as a kit, and its name already
keeps it apart from the plain product.
"""

from __future__ import annotations

import re

from normalize import parse_size

_SET_WORD_RE = re.compile(r"(?<![^\W\d_])(?:СЕТ|SET|ГИФТ|GIFT|КОМПЛЕТ|KOMPLET|ПАКЕТ\s+ПОДАРОК)(?![^\W\d_])", re.IGNORECASE)
_FREE_RE = re.compile(r"(?:ГРАТИС|GRATIS|ПОДАРОК|PODAROK|FREE|БЕСПЛАТН\w*|BESPLATN\w*)", re.IGNORECASE)
# extras that are a gift, not a second product to compare
_ACCESSORY_RE = re.compile(
    r"(?<![^\W\d_])(?:ЧАШ\w*|ČAŠ\w*|CA[SŠ]A|ШОЛЈ\w*|ШОЉ\w*|ŠOLJ\w*|КРИГЛ\w*|MUG|НЕСЕСЕР\w*|NESESER\w*|ТОРБ\w*|TORB\w*|"
    r"КЕСА|KESA|BAG|ПРИВЕЗОК\w*|PRIVEZOK|ЛАЖИЧК\w*|ЛАЖИЦ\w*|ТЕГЛИЧК\w*|ТЕГЛА|TEGL\w*|"
    r"ОГЛЕДАЛ\w*|OGLEDAL\w*|ЧЕШЕЛ\w*|ЧЕТКА|ПЕШКИР\w*|PEŠKIR\w*|ЧАДОР\w*|ФИЛЏАН\w*|FILXAN\w*|"
    r"ТАЦН\w*|ЧИНИ\w*|ČINI\w*|МЕРИЦ\w*|МЕРИЛК\w*|MERILK\w*|ДАСК\w*|ПРЕСТИЛК\w*|ЧОРАП\w*|ПОДМЕТНУВАЧ\w*|ТОПК\w*|ЗДЕЛ\w*|ПОСЛУЖАВНИК\w*|ШТИТНИК\w*|ФУТРОЛ\w*|FUTROL\w*)(?![^\W\d_])",
    re.IGNORECASE,
)
_N_PLUS_N_RE = re.compile(r"(?<![\d.,])\d{1,2}\s*\+\s*\d{1,2}(?![\d.,]|\s*(?:МЛ|ML|Л|L|ГР|GR|Г|G|КГ|KG)(?![^\W\d_]))", re.IGNORECASE)
_SIZE_RE = re.compile(
    r"\(?\d+(?:[.,]\d+)?\s*(?:[XХxх*/]\s*\d+(?:[.,]\d+)?\s*)?(?:МЛ|ML|ЛИТ|ЛТ|Л|L|ГР|GR|Г|G|КГР|КГ|KG|КОМ|KOM|ПАР|PAR|H)?\.?\)?(?![^\W\d_])",
    re.IGNORECASE,
)
_HAS_SIZE_RE = re.compile(r"\d\s*(?:МЛ|ML|ЛИТ|ЛТ|Л|L|ГР|GR|Г|G|КГР|КГ|KG)(?![^\W\d_])", re.IGNORECASE)
_SPLIT_RE = re.compile(r"\+|\s&\s|(?<=[МMЛLГG])&(?=[^\W\d_])", re.IGNORECASE)
_WORD_RE = re.compile(r"[^\W\d_]{2,}")
_FILLER = {"ЗА", "СО", "ОД", "И", "ВО", "НА", "ZA", "SO", "OD", "VO", "NA", "WITH", "AND"}
# the pack, not an extra: "ГРАНТС ВИСКИ 700МЛ+КУТИЈА" is the whisky in a gift box
_PACKAGING = {"КУТИЈА", "КУТИЈ", "КУТИ", "КУТ", "KUTIJA", "KUTIJ", "ЛИМЕНА", "ЛИМЕНКА", "LIMENA", "LIMENKA",
              "МЕТАЛНА", "METAL", "МЕТАЛ", "ПОКЛОН", "POKLON"}
# Spar mixes scripts inside a word ("SO ЧAШA"): read Latin lookalikes as Cyrillic
_LATIN_LOOKALIKES = str.maketrans("AEOKMTJIaeokmtji", "АЕОКМТЈИаеокмтји")


def _accessory(word: str) -> bool:
    return bool(_ACCESSORY_RE.fullmatch(word) or _ACCESSORY_RE.fullmatch(word.translate(_LATIN_LOOKALIKES)))


def _words(text: str) -> set[str]:
    return {w.upper() for w in _WORD_RE.findall(text)} - _FILLER


_BONUS_PART_RE = re.compile(r"^\s*\d+(?:[.,]\d+)?\s*(?:МЛ|ML|ЛИТ|Л|L|ГР|GR|Г|G|КГ|KG|%)(?![^\W\d_])", re.IGNORECASE)


def _extras(raw: str) -> list[tuple[str, list[str]]]:
    """The parts after each '+' that name something new, with their new
    words in order: not a bare size ("+240ГРАТИС"), not a free extra amount
    ("250Г+50Г ПОДАРОК"), not only a free word, not words said earlier."""
    parts = _SPLIT_RE.split(raw)
    seen = _words(parts[0])
    out = []
    for part in parts[1:]:
        if _BONUS_PART_RE.match(part) and _FREE_RE.search(part):
            continue
        rest = _FREE_RE.sub(" ", _SIZE_RE.sub(" ", part))
        new = [w.upper() for w in _WORD_RE.findall(rest) if w.upper() not in seen and w.upper() not in _FILLER and w.upper() not in _PACKAGING]
        if new:
            out.append((part, new))
        seen |= _words(part)
    return out


def _is_gift(part: str, new: list[str]) -> bool:
    """Free ("+ПОДАРОК ЧЕТКА", "+КУЛЕН ГРАТИС"), or an accessory named first
    ("+2ЧАШИ"; "+ГЕЛ КУТИЈА" is a gel in a box, a paid product)."""
    return bool(_FREE_RE.search(part) or _accessory(new[0]))


def set_kind(raw: str | None) -> str | None:
    if not raw or not _SPLIT_RE.search(raw):
        return None
    size = parse_size(raw)
    if size and size.bonus:
        return None
    text = _N_PLUS_N_RE.sub(" ", raw)  # 6+1 ГРАТИС, 3+1
    if not _SPLIT_RE.search(text):
        return None
    extras = _extras(text)
    if not extras:
        return None
    set_word = bool(_SET_WORD_RE.search(raw))
    first = _SPLIT_RE.split(text)[0]
    # without a set word, a second product needs its own size after a sized
    # first one (Spar "VINO SMEDEREVKA 2H1L+KOЖUVЧANKA 2H1.5L"), or be a gift
    if not set_word and not any(_is_gift(p, new) for p, new in extras) and not (
        _HAS_SIZE_RE.search(first) and any(_HAS_SIZE_RE.search(p) for p, _ in extras)
    ):
        return None
    if all(_is_gift(p, new) for p, new in extras):
        return "gift"
    return "bundle"


_GLUED_SET_RE = re.compile(r"[^\W\d_]{3}(?:СЕТ|SET)", re.IGNORECASE)  # "АФРОДИТАСЕТ", "АРОКСОЛСЕТЕЛЕКТРИЧЕН"
_GIFT_WORD_RE = re.compile(r"ПОДАРОК|PODAROK|ГРАТИС|GRATIS|ПОКЛОН|POKLON|GIFT|ГИФТ", re.IGNORECASE)


def plain(raw: str | None) -> bool:
    """Clearly one product: no set or gift word, no accessory, nothing new
    after a '+'. Looser than set_kind() is None: "SET MERSI 250GR SO VINO"
    is no set_kind but isn't plain either, so the merge guard leaves it be."""
    if not raw:
        return True
    if giftish(raw):  # also "БИФИТЕР ЏИН 1 ЧАША 0.7Л"
        return False
    text = _N_PLUS_N_RE.sub(" ", raw)
    if _SPLIT_RE.search(text) and _extras(text) and not (parse_size(raw) or _NO_SIZE).bonus:
        return False
    return True


class _NoSize:
    bonus = None


_NO_SIZE = _NoSize()


def set_conflict(a: list[str], b: list[str]) -> bool:
    """Can't be one gold product: one side has a set, the other is all plain."""
    def one_way(x, y):
        return any(set_kind(r) for r in x) and bool(y) and all(plain(r) for r in y)
    return one_way(a, b) or one_way(b, a)


def giftish(raw: str | None) -> bool:
    """Says set, gift or an accessory ("СО 2 ЧАШИ"); not just a '+'."""
    return bool(raw) and (bool(_SET_WORD_RE.search(raw) or _GIFT_WORD_RE.search(raw) or _GLUED_SET_RE.search(raw))
                          or any(_accessory(w) for w in _WORD_RE.findall(raw)))


def stated_size(raw: str | None) -> bool:
    return bool(raw and _HAS_SIZE_RE.search(raw))
