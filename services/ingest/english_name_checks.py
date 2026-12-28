"""Rules that find bad English product names, for quality_checks.py. They read
names and return what looks wrong; a person decides.

- untranslated_words(): a Macedonian word left in Latin letters ("PEKABESKO
  Alpska Salami"). A word counts only when most other names holding it do
  translate it, so words that stay as they are (ajvar, kulen) don't.
- size_problem(): the Macedonian name prints a size and the English one
  doesn't, or prints another ("... 500мл" / "... 300ml").

From the review of 2026-12-28 (1,122 names corrected)."""

import re
import unicodedata
from collections import Counter
from collections.abc import Iterable
from pathlib import Path

MIN_NAMES = 8  # a word in fewer names says nothing about how it is translated
MAX_KEPT_SHARE = 0.25  # kept as-is in more of its names than this: a word we keep

_LATIN = dict(zip("абвгдѓежзѕијклљмнњопрстќуфхцчџш",
                  ["a", "b", "v", "g", "d", "gj", "e", "z", "z", "z", "i", "j", "k", "l", "lj", "m", "n", "nj",
                   "o", "p", "r", "s", "t", "kj", "u", "f", "h", "c", "c", "dz", "s"]))
_WORD_RE = re.compile(r"[^\W\d_]{4,}")
_CYRILLIC_RE = re.compile("[\u0400-\u04ff]")
_KEPT_FILE = Path(__file__).resolve().parent / "data" / "english_kept_words.txt"

_UNITS = {"мл": ("ml", 1), "ml": ("ml", 1), "л": ("ml", 1000), "l": ("ml", 1000), "cl": ("ml", 10),
          "г": ("g", 1), "гр": ("g", 1), "g": ("g", 1), "gr": ("g", 1), "кг": ("g", 1000), "kg": ("g", 1000)}
_SIZE_RE = re.compile(r"(?<![\w.,-])(?:(\d+)\s*[xх×*]\s*)?(\d+(?:[.,]\d+)?)\s*(мл|ml|кг|kg|гр|gr|cl|л|l|г|g)(?!\w)", re.IGNORECASE)


def kept_words() -> set[str]:
    """Macedonian words a person checked and keeps in English names."""
    lines = _KEPT_FILE.read_text(encoding="utf-8").splitlines()
    return {w.strip().lower() for w in lines if w.strip() and not w.startswith("#")}


def _latin(word: str) -> str:
    return "".join(_LATIN.get(ch, ch) for ch in word)


def _plain(text: str) -> str:
    """Lower case, accents dropped: "Suđuk" and "Kaškaval" read like our transliteration."""
    text = unicodedata.normalize("NFD", text.lower().replace("đ", "gj"))
    return "".join(ch for ch in text if not unicodedata.combining(ch))


def _without_brand(name: str, brand: str | None) -> str:
    brand = re.sub(r"\s*\(.*\)$", "", brand or "")
    return name[len(brand):] if brand and name.upper().startswith(brand.upper()) else name


def untranslated_words(names: Iterable[tuple], kept: set[str] | None = None) -> dict:
    """names: (id, Macedonian, English, brand Macedonian, brand English).
    Returns id -> the Macedonian words its English name only transliterates."""
    kept = kept_words() if kept is None else kept
    seen, as_is, hits = Counter(), Counter(), []
    for id_, mk, en, brand_mk, brand_en in names:
        words = {w for w in _WORD_RE.findall(_without_brand(mk or "", brand_mk).lower()) if _CYRILLIC_RE.search(w)}
        english = set(_WORD_RE.findall(_plain(_without_brand(en or "", brand_en))))
        left = {w for w in words if _latin(w) in english}
        seen.update(words)
        as_is.update(left)
        if left:
            hits.append((id_, left))
    out = {}
    for id_, left in hits:
        bad = sorted(w for w in left if w not in kept and seen[w] >= MIN_NAMES and as_is[w] / seen[w] < MAX_KEPT_SHARE)
        if bad:
            out[id_] = bad
    return out


def _sizes(name: str) -> tuple[set, set]:
    """The amounts a name prints, and with "NxSIZE" its total too."""
    printed, totals = set(), set()
    for n, value, unit in _SIZE_RE.findall(name or ""):
        base, factor = _UNITS[unit.lower()]
        amount = float(value.replace(",", ".")) * factor
        printed.add((base, round(amount, 2)))
        totals.add((base, round(amount * int(n or 1), 2)))
    return printed, totals


def size_problem(mk: str | None, en: str | None) -> str | None:
    """"missing" / "differs", or None. A size is only compared when both
    names print exactly one, since sets print their parts differently."""
    (a, a_total), (b, b_total) = _sizes(mk), _sizes(en)
    if not a:
        return None
    if not b:
        return "missing"
    if len(a) == len(b) == 1 and not (a | a_total) & (b | b_total):
        return "differs"
    return None
