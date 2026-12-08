"""dm.mk's exact product text, from the Publitas page text (2026-11-08).

The flyer pages are images, so `parsers/dm_mk.py` reads them by OCR, and OCR
misreads names ("ЛИВЕ ФАРБА" for "ЛИВЕ ФАРБА ЗА КОСА 94", "жиЈАлурон") and
SKUs. Publitas also serves each page's PDF text: `spreads.json` (the same
file the adapter reads the page images from) has a `text` per page, one
table cell per line. The adapter archives those responses beside the
images (labels `text&category=X&part=N`; `spreads.json` is paged, 80 pages
a response).

The text has no positions. It is the PDF's content stream, column by column
(descriptions, SKUs, names, prices, availability, promo columns), and the
column order varies by page. Within a column the cells are in row order, so
on most pages the i-th SKU line and the i-th name line are one row: dm
lists most products on two rows with the same SKU and name, and on
2026-11-08 every such pair agreed on 390 of 420 pages (`PageText.by_sku`).
Where the counts or a pair disagree, the page has only its set of exact
name lines (`PageText.names`).

`correct_rows()` keeps OCR for rows, prices and SKUs and takes the exact
name: the SKU's name when the OCR reading still looks like it (`SKU_RATIO`,
so a misread SKU can't rename a row), else the closest name line on the
page when clearly closest (`TEXT_RATIO`, `TEXT_LEAD`). A row whose SKU OCR
missed takes the SKU of the name it matched, when only one SKU has it.
Anything else keeps its OCR reading.
"""

import json
import re
from collections import Counter

from rapidfuzz import fuzz, process

SKU_RATIO = 70      # OCR reading vs the text's name for that SKU (token_set_ratio)
TEXT_RATIO = 85     # OCR reading vs a name line of the page (ratio)
TEXT_LEAD = 3       # points ahead of the next-best line

_HEADER_WORDS = {"ТЕКОВНА", "ПРОДАЖНА", "ЕДИНЕЧНА", "ЦЕНА", "РЕДОВНА", "ОПИС", "ШИФРА", "НАЗИВ", "НА",
                 "ПРОИЗВОД", "ДОСТАПНОСТ", "100МЛ/100Г/1", "ПАРЧЕ"}
_NUM = r"(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?|-)"
_PRICE_RE = re.compile(rf"{_NUM}\s*ден\.?")
# a whole-denar price: a selling price, never a unit price (those have decimals)
_WHOLE_PRICE_RE = re.compile(r"(?<![\d.,])\d{1,3}(?:,\d{3})*\s*ден\.|(?<![\d.,])\d+\s*ден\.")
_UNIT_PRICE_RE = re.compile(r"((?:\d{1,3}(?:,\d{3})+|\d+)[.,]\d{2}\s*ден\.)")
_GLUED_PRICE_RE = re.compile(rf"(?<=[А-ШЃЅЈЉЊЌЏ])\d+(?:[.,]\d+)?\s*ден\.?$")
_SKU_RE = re.compile(r"\d{4,7}")
# the availability column names stores in Latin ("dm City Mall"); a name
# never has a Latin word, only a stray look-alike letter ("ЗАЈAНУВАЊЕ")
_LATIN_WORD_RE = re.compile(r"[A-Za-z]{2,}")
_LATIN_KEEP = ("XXL",)
_LOOKALIKE = str.maketrans("ABCEHKMOPTXaceopx", "АВСЕНКМОРТХасеорх")
_NOT_NAME_START = re.compile(r"(?:во|стоковна|до|излегува)\b")
_CONTINUATION_RE = re.compile(r"(?:\d+(?:[.,]\d+)?\s*(?:МЛ|Г|ГР|Л|КГ|ММ|СМ|ПАРЧЕ|ПАРЧИЊА|П)\.?\s*)+")


def page_texts(blobs: list[bytes]) -> dict[int, str]:
    """{page number: text} from a category's archived spreads.json parts."""
    out: dict[int, str] = {}
    for blob in blobs:
        for spread in json.loads(blob or b"[]"):
            for page in spread.get("pages", []):
                out[int(page["number"])] = page.get("text") or ""
    return out


def _kind(line: str, label: str) -> str:
    if _SKU_RE.fullmatch(line):
        return "sku"
    if line == label:
        return "label"
    if _PRICE_RE.fullmatch(line) or "опуст" in line:
        return "price"
    stripped = line
    for keep in _LATIN_KEEP:
        stripped = stripped.replace(keep, "")
    if _LATIN_WORD_RE.search(stripped) or _NOT_NAME_START.match(line) or "залихи" in line:
        return "other"
    if set(line.split()) <= _HEADER_WORDS:
        return "head"
    if re.search(r"[А-ШЃЅЈЉЊЌЏ]{2}", line):
        return "name"
    return "other"


def _fix_name(line: str) -> str:
    line = _GLUED_PRICE_RE.sub("", line).strip()
    # a stray Latin look-alike inside a Cyrillic word
    return re.sub(r"\S+", lambda m: m.group().translate(_LOOKALIKE)
                  if re.search(r"[А-я]", m.group()) else m.group(), line)


class PageText:
    """One page's SKUs and exact names, and SKU -> name where they line up."""

    def __init__(self, text: str):
        lines = [x.strip() for x in text.split("\n") if x.strip()]
        label = Counter(lines).most_common(1)[0][0] if lines else ""
        self.skus: list[str] = []
        names: list[str] = []
        for line in lines:
            kind = _kind(line, label)
            if kind == "sku":
                self.skus.append(line)
            elif kind == "name":
                name = _fix_name(line)
                if names and _CONTINUATION_RE.fullmatch(name):
                    names[-1] = f"{names[-1]} {name}"  # a name wrapped onto a second line
                else:
                    names.append(name)
        self.names = sorted(set(names))
        self.by_sku: dict[str, str] = {}
        if len(names) == len(self.skus) and all(
                names[i] == names[i + 1] for i in range(len(names) - 1) if self.skus[i] == self.skus[i + 1]):
            for sku, name in zip(self.skus, names):
                self.by_sku.setdefault(sku, name)
        skus_of: dict[str, set] = {}
        for sku, name in self.by_sku.items():
            skus_of.setdefault(name, set()).add(sku)
        self.sku_of_name = {name: next(iter(s)) for name, s in skus_of.items() if len(s) == 1}
        # every selling price printed on the page: OCR's price is checked
        # against it. Selling prices are whole denars ("915 ден.", "1,199
        # ден.", a promo line's "185 ден. 129 ден."); unit prices always
        # print two decimals ("35.19 ден.", "9.00 ден.") and are left out,
        # or a misread "9" passed as Ariel's price because "9.00 ден." was a
        # unit price on its page (2026-12-08).
        self.prices = {v for v in (_price_or_none(m.group()) for line in lines
                                   for m in _WHOLE_PRICE_RE.finditer(line)) if v is not None}
        # each SKU's own price and unit price, by position: the current-price
        # cells ("915 ден." alone on a line, each followed by its unit price
        # when the page prints one) run in row order like the SKUs, so when
        # there are exactly as many as SKUs the i-th is the i-th row's (178
        # of 215 pages on 2026-12-08). Not always right: on some pages the
        # cells come out in another order with the count still equal
        # (Mr. Muscolo 355 read as 79), so parsers/dm_mk.py only takes it
        # with OCR's agreement or as a tie-break. A SKU given two prices is
        # left out.
        cells: list[tuple[float, float | None]] = []
        for i, line in enumerate(lines):
            if _WHOLE_PRICE_RE.fullmatch(line):
                nxt = lines[i + 1] if i + 1 < len(lines) else ""
                unit = _UNIT_PRICE_RE.match(nxt)
                cells.append((_price(line), _price(unit.group(1)) if unit else None))
        self.price_by_sku: dict[str, tuple[float, float | None]] = {}
        if cells and len(cells) == len(self.skus):
            clash: set[str] = set()
            for sku, cell in zip(self.skus, cells):
                if self.price_by_sku.setdefault(sku, cell)[0] != cell[0]:
                    clash.add(sku)
            for sku in clash:
                del self.price_by_sku[sku]


def _price(s: str) -> float:
    s = re.sub(r"\s*ден\.?$", "", s.strip())
    return float(s.replace(",", "")) if re.search(r",\d{3}", s) else float(s.replace(",", "."))


def _price_or_none(s: str) -> float | None:
    try:
        return _price(s)
    except ValueError:  # "- ден."
        return None


def _norm(s: str) -> str:
    return re.sub(r"[^\w]+", " ", s.upper()).strip()


def match_name(page: PageText, reading: str, sku: str | None) -> tuple[str | None, str]:
    """(exact name, how) for one OCR row, or (None, '') to keep the reading."""
    r = _norm(reading)
    exact = page.by_sku.get(sku) if sku else None
    if exact and (not r or fuzz.token_set_ratio(r, _norm(exact)) >= SKU_RATIO):
        return exact, "sku"
    if len(r) < 6 or not page.names:
        return None, ""
    best = process.extract(r, page.names, scorer=fuzz.ratio, processor=_norm, limit=2)
    if best and best[0][1] >= TEXT_RATIO and (len(best) < 2 or best[0][1] - best[1][1] >= TEXT_LEAD):
        return best[0][0], "text"
    return None, ""


def correct_rows(rows: list[dict], page: PageText) -> tuple[list[dict], Counter]:
    """Rows with OCR names (raw_string) replaced by the exact ones and a
    missing SKU filled from the exact name, plus counts by how.

    Two rows ending on one name would be one listing in the price batch:
    with one SKU between them (or none) they were two readings of one
    product and the first stays; with two SKUs, a row matched by text alone
    goes back to its OCR reading."""
    how: Counter = Counter()
    done: list[tuple[dict, str]] = []
    for row in rows:
        name, h = match_name(page, row["raw_string"], row.get("chain_sku"))
        new = dict(row)
        if name:
            new["raw_string"] = name
            if not new.get("chain_sku") and name in page.sku_of_name:
                new["chain_sku"] = page.sku_of_name[name]
                how["sku_filled"] += 1
        done.append((new, h or "ocr"))
    by_name: dict[str, list[int]] = {}
    for i, (new, _h) in enumerate(done):
        by_name.setdefault(new["raw_string"], []).append(i)
    out: list[dict] = []
    for i, (new, h) in enumerate(done):
        group = by_name[new["raw_string"]]
        if len(group) > 1:
            skus = {done[g][0].get("chain_sku") for g in group} - {None}
            if len(skus) <= 1:
                if i != min(group, key=lambda g: (done[g][0].get("chain_sku") is None, g)):
                    how["same_product_dropped"] += 1
                    continue
            elif h == "text":
                new, h = dict(rows[i]), "ocr_collision"
        how[h] += 1
        out.append(new)
    return out, how
