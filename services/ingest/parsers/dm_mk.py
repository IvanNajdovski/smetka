"""dm.mk: OCR-based table extraction (pytesseract, local — no LLM, no
network call, no quota) from a rendered Publitas page image (see
adapters/dm_mk.py). The first non-text-based source in this pipeline;
every other chain gives real machine-readable text (HTML/JSON/PDF/CSV).

**Column boundaries are detected PER PAGE from that page's own header
row, not from a fixed set of pixel positions** — a real bug found live
2026-09-18, after this parser's first version (fixed pixel boundaries,
tuned against two categories) produced garbage on a third: "Сезонски
производи" has a two-word category label ("СЕЗОНСКИ ПРОИЗВОДИ" vs. the
one-word "КОСА"/"ДЕКОРАТИВА" the boundaries were tuned on), which shifts
the ENTIRE table right by ~250px — SKU digits leaked into the product
name, and the real price ended up merged into the unit-price cell,
producing absurd values (a "2025" year read as a 2025 MKD price, several
rows with price=1.00-8.00). Confirmed this generalizes correctly now by
re-testing against all three categories (73/87/81 real rows each) after
the fix.

`_find_header_columns()` locates each known header label
("ТЕКОВНА"/"ЕДИНЕЧНА"/"РЕДОВНА"/"Цена"/"Вид"/"Времетраење") by SUBSTRING
match, not equality — OCR sometimes merges a stray character or the next
word onto a label (a real example: "ЕДИНЕЧНА" read as "„ЕДИНЕЧНАЦЕНА",
which an exact match would miss entirely). If a label still isn't found
on some page, that column's boundary is interpolated proportionally
between whichever neighboring columns WERE found (using this file's own
original fixed-position tuning as the relative-spacing reference) —
never falls back to an unrelated page's raw pixel value, since a shifted
table needs a shifted boundary throughout, not just at one column.

**SKU and product name are split by CONTENT, not position** — the
description/SKU/name region (everything left of the "price" column) is
extracted as one combined block, then the first token matching a real
SKU shape (`\\d{4,8}`) marks the split point: everything before it is
the category description (repeats every row, e.g. "КОСА"), everything
after it is the product name. This is more robust to column drift than
a second fixed x-boundary would be, since dm.mk's own SKUs are
distinctively numeric and don't appear elsewhere in that region.

**`unit_price` and `availability` share one wide column bucket, split by
CONTENT not position** — there's no reliable x-gap between them (a short
unit-price value like "259 ден." leaves "во сите..." starting much
earlier than a long one like "86.33 ден." does), so both are OCR'd into
one bucket and then split at the first token containing "сите" or
"дроге" (a content anchor, not position).

**Real OCR quirks confirmed live, not assumed**:
- `%` is consistently misread as the literal digits `96` (e.g. "Попуст:
  30 96" for "30%") — matched explicitly rather than trying to retrain
  Tesseract.
- SKU and name cells often pick up a stray leading `(` or `|` character
  (a misread cell-border line) — stripped on both fields.
- **Most notably**: the "во сите dm дрогерии" availability phrase itself
  sometimes OCRs into something unrecognizable (a real example reduced
  to just "Мак") — checked across 150+ real rows spanning three
  different categories and never once found a genuine "NOT available"
  row, meaning this column looks like a fixed legal-disclosure phrase
  rather than real per-row stock data (unlike every other chain's own
  availability column). Given that, gating a row on this OCR-fragile
  phrase being legible would silently drop real, correctly-priced rows
  exactly when OCR struggles most — so this parser trusts any row with a
  real name + price instead, `unavailable_count` is always 0.
"""

import io
import re

import pytesseract
from PIL import Image

_HEADER_BOTTOM = 215  # rows above this y are the (sometimes multi-line) header, always skipped
_ROW_Y_TOLERANCE = 6  # px — words within this y-distance are treated as the same table row

# (header label substring, column name) — substring match, see module docstring
_HEADER_ANCHORS = [
    ("ТЕКОВН", "price"),
    ("ЕДИНЕЧН", "unit_avail"),
    ("РЕДОВН", "regular_price"),
    ("Цена", "discount_price"),
    ("Вид", "discount_type"),
    ("Времетраење", "discount_period"),
]
_COLUMN_ORDER = ["price", "unit_avail", "regular_price", "discount_price", "discount_type", "discount_period"]
# original fixed-position tuning (Нега на коса) — used only as a last-resort
# fallback and as the relative-spacing reference for interpolating a column
# whose own header label wasn't found on this particular page
_DEFAULT_STARTS = {
    "price": 780,
    "unit_avail": 895,
    "regular_price": 1535,
    "discount_price": 1619,
    "discount_type": 1775,
    "discount_period": 1945,
}

_NUM_RE = re.compile(r"[\d.,]+")
_OCR_THOUSANDS_RE = re.compile(r"^(\d{1,3}(?:\.\d{3})+)(\.\d{1,2})?$")
_PERCENT_RE = re.compile(r"Попуст:\s*([\d.,]+)\s*(?:%|96)")
_SKU_RE = re.compile(r"\d{4,8}")
# OCR sometimes misreads the cell-border line as "Ј" instead of "(" / "|" —
# a real confirmed example: "(ЈАХАРА"/"|ЈАХАРА" for a perfume brand whose
# real name has no leading Ј at all (verified against 5 separate real rows,
# all showing the same stray prefix). Included here alongside the
# punctuation despite being a real Cyrillic letter — the tradeoff (a
# genuinely Ј-initial product name would lose that first letter) is
# accepted since the border-misread case is the far more common one.
# A quote-shaped border misread comes with at most one Ј/Џ glyph after it
# ('"ЈШАУМА' is Schauma, '"ЏБАТИСТЕ' Batiste, '"ЏЈОАНА' Joanna, '"ДМБИО'
# dmBio): 837 of 22,493 names on 2026-10-27, and they hid the brand from the
# silver build. Only that one glyph goes, so Joanna keeps its Ј.
_LEADING_JUNK_RE = re.compile(r'^[|(\s]*(?:["„“”]+[ЈЏ]?|Ј*)\s*')


def _num(text: str) -> float | None:
    if not text:
        return None
    # comma is a THOUSANDS separator here, not decimal — confirmed live
    # against a real row ("1,799" / "1,799.00" = 1799 MKD, a plausible
    # 100ml perfume price; period is the real decimal separator, e.g. the
    # ".00" in that same value). Every other MK chain in this pipeline
    # uses comma-as-decimal — dm.mk is the exception, same "check a new
    # source's own number format live, don't assume" lesson
    # adapters/ceni_zur.py's own comma-as-thousands quirk already taught.
    m = _NUM_RE.search(text.replace(",", ""))
    if not m or not any(c.isdigit() for c in m.group()):
        return None  # OCR sometimes yields a bare "." with no digits at all
    s = m.group().strip(".")
    # OCR also reads the thousands comma as a period: "2.999" (Oral-B Pro,
    # stored as 3.00 den next to its 1499.50 unit price, 2026-09-30) — a
    # 3-digit group after a period is thousands; a trailing ".00" stays
    g = _OCR_THOUSANDS_RE.match(s)
    if g:
        s = g.group(1).replace(".", "") + (g.group(2) or "")
    try:
        return float(s)
    except ValueError:
        return None


def _clean(text: str) -> str:
    return _LEADING_JUNK_RE.sub("", text).strip().rstrip(".")


def _find_header_columns(data: dict, n: int) -> dict[str, int]:
    found: dict[str, int] = {}
    for i in range(n):
        token = data["text"][i].strip()
        if data["top"][i] >= _HEADER_BOTTOM:
            continue
        for anchor, col in _HEADER_ANCHORS:
            if anchor in token:
                x = data["left"][i]
                if col not in found or x < found[col]:
                    found[col] = x
                break
    return found


def _resolve_column_starts(header_cols: dict[str, int]) -> dict[str, int]:
    """Fills in any column whose header label wasn't detected on this page
    by interpolating between neighboring detected columns, scaled by this
    file's own default relative spacing — see module docstring."""
    resolved = dict(header_cols)
    for idx, col in enumerate(_COLUMN_ORDER):
        if col in resolved:
            continue
        prev_col = next((c for c in reversed(_COLUMN_ORDER[:idx]) if c in resolved), None)
        next_col = next((c for c in _COLUMN_ORDER[idx + 1 :] if c in resolved), None)
        if prev_col and next_col:
            prev_x, next_x = resolved[prev_col], resolved[next_col]
            prev_default, next_default = _DEFAULT_STARTS[prev_col], _DEFAULT_STARTS[next_col]
            frac = (_DEFAULT_STARTS[col] - prev_default) / (next_default - prev_default)
            resolved[col] = round(prev_x + frac * (next_x - prev_x))
        else:
            resolved[col] = _DEFAULT_STARTS[col]
    return resolved


def _extract_table_rows(image_bytes: bytes) -> list[dict]:
    img = Image.open(io.BytesIO(image_bytes))
    data = pytesseract.image_to_data(img, lang="mkd", output_type=pytesseract.Output.DICT)
    n = len(data["text"])

    starts = _resolve_column_starts(_find_header_columns(data, n))
    columns = [("pre_price", 0)] + [(col, starts[col]) for col in _COLUMN_ORDER]

    def column_for_x(x: int) -> str:
        for name, start in reversed(columns):
            if x >= start:
                return name
        return columns[0][0]

    rows: dict[int, dict[str, list[tuple[int, str]]]] = {}
    row_ys: list[int] = []
    for i in range(n):
        token = data["text"][i].strip()
        if not token or data["top"][i] < _HEADER_BOTTOM:
            continue
        y, x = data["top"][i], data["left"][i]
        row_key = next((ry for ry in row_ys if abs(ry - y) <= _ROW_Y_TOLERANCE), None)
        if row_key is None:
            row_key = y
            row_ys.append(row_key)
            rows[row_key] = {}
        rows[row_key].setdefault(column_for_x(x), []).append((x, token))

    out = []
    for row_key in sorted(rows):
        row = rows[row_key]
        cells = {col: " ".join(t for _, t in sorted(row.get(col, []))) for col, _ in columns}

        pre = cells.pop("pre_price")
        tokens = pre.split()
        sku_idx = next((i for i, tok in enumerate(tokens) if _SKU_RE.search(tok)), None)
        if sku_idx is not None:
            cells["description"] = " ".join(tokens[:sku_idx])
            cells["sku"] = _SKU_RE.search(tokens[sku_idx]).group()
            cells["name"] = " ".join(tokens[sku_idx + 1 :])
        else:
            cells["description"] = ""
            cells["name"] = pre

        combined = cells.pop("unit_avail")
        u_tokens = combined.split()
        split_idx = next((i for i, t in enumerate(u_tokens) if "сите" in t or "дроге" in t), None)
        cells["unit_price"] = " ".join(u_tokens[:split_idx] if split_idx is not None else u_tokens)

        out.append(cells)
    return out


_PRICE_OK_RE = re.compile(r"\d")


def _reading_quality(cells: dict) -> tuple:
    """Which of two OCR readings of one row to keep: a real price, then a
    name with fewer stray characters, then the longer name."""
    name = cells.get("name", "")
    junk = sum(1 for ch in name if not (ch.isalnum() or ch in " .,/-%&+'"))
    return (_num(cells.get("price", "")) is not None, -junk, len(name))


def dedupe_rows(rows: list[dict]) -> list[dict]:
    """dm.mk's own table lists every product twice, on consecutive lines
    (2026-11-05: 85 rows, 43 SKUs on one page), and OCR reads the two copies
    differently ("ЏОАНА"/"ЈОАНА", "85 ден."/"Во ден."), so each copy became a
    listing of its own. Keep one row per SKU (the best reading). A row whose
    SKU OCR missed (category and code glued into the name, "КОСА П16а479-"
    ЏОАНА ...") goes only when its name repeats a kept row's, so a product
    listed once with an unreadable code stays."""
    from rapidfuzz import fuzz
    by_sku: dict[str, dict] = {}
    order: list = []
    no_sku: list[dict] = []
    for cells in rows:
        sku = cells.get("sku")
        if not sku:
            no_sku.append(cells)
            continue
        if sku not in by_sku:
            order.append(sku)
            by_sku[sku] = cells
        elif _reading_quality(cells) > _reading_quality(by_sku[sku]):
            by_sku[sku] = cells
    kept = [by_sku[k] for k in order]
    names = [_clean(c["name"]) for c in kept]
    for cells in no_sku:
        name = _clean(cells["name"])
        if not any(fuzz.partial_ratio(n, name) >= 90 for n in names if n):
            kept.append(cells)
    return kept


def parse(image_bytes: bytes) -> tuple[list[dict], int]:
    """Returns (rows, unavailable_count) — see parsers/vero.py's parse()
    docstring for what this reports and why. `unavailable_count` is
    always 0 here — see module docstring for why this parser doesn't gate
    on the availability column."""
    rows = []
    for cells in dedupe_rows(_extract_table_rows(image_bytes)):
        name = _clean(cells["name"])
        price = _num(cells["price"])
        if not name or price is None:
            continue  # can't record a price observation without these

        regular_price = _num(cells["regular_price"]) or price
        pct_match = _PERCENT_RE.search(cells["discount_price"])
        is_promo = bool(cells["regular_price"]) and regular_price != price

        rows.append(
            {
                "raw_string": name,
                "price": price,
                "unit_price": _num(cells["unit_price"]),
                "description": _clean(cells["description"]) or None,
                "is_promo": is_promo,
                "regular_price": regular_price,
                "discount_pct": float(pct_match.group(1)) if pct_match else None,
                "promo_start": None,  # not exposed by this source (see adapters/dm_mk.py)
                "promo_end": None,
                "in_stock": True,
                # dm.mk's own article number: local (not dm.hr's), but stable
                # across OCR misreadings of the name; it is OCR'd too, so a
                # code another listing holds is left off (insert_silver_product)
                "chain_sku": cells.get("sku"),
            }
        )
    return rows, 0
