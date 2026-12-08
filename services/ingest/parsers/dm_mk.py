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

import hashlib
from collections import Counter
import io
import re

import statistics

import pytesseract
from PIL import Image, ImageChops, ImageOps

from parsers import dm_text

# Pixel values below are for the 2275 px wide page (Publitas's "at2000");
# _extract_table_rows scales them by the page's real width (2026-11-08: the
# adapter takes "at2400", 2730 px, where OCR reads ~97% of SKUs vs ~45%)
_BASE_WIDTH = 2275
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


# OCR reads the second line of a two-line name (or a lone size or count) as
# a row of its own: "1 ПАРЧЕ 40", "-\" ЗА", "200МЛ", "ДОМАЌИНСТВО". A name
# with no word of 3+ letters besides these fillers is such a fragment.
_FRAGMENT_FILLERS = {"ПАРЧЕ", "ПАРЧИЊА", "ПАРЧЕЈ", "ДОМАЌИНСТВО", "ФУДБАЛ", "ТАБЛЕТИ", "КАПСУЛИ", "КОМАДИ", "БЕЖ", "БАР", "КРЕМА", "ПВ", "ЗА"}
_WORD_RE = re.compile(r"[^\W\d_]{3,}")


def is_name_fragment(name: str) -> bool:
    return not any(w.upper() not in _FRAGMENT_FILLERS for w in _WORD_RE.findall(name))


def _clean(text: str) -> str:
    return _LEADING_JUNK_RE.sub("", text).strip().rstrip(".")


def _find_header_columns(data: dict, n: int, header_bottom: int = _HEADER_BOTTOM) -> dict[str, int]:
    found: dict[str, int] = {}
    for i in range(n):
        token = data["text"][i].strip()
        if data["top"][i] >= header_bottom:
            continue
        for anchor, col in _HEADER_ANCHORS:
            if anchor in token:
                x = data["left"][i]
                if col not in found or x < found[col]:
                    found[col] = x
                break
    return found


def _in_order(header_cols: dict[str, int]) -> dict[str, int]:
    """The detected header labels that sit left to right in _COLUMN_ORDER:
    the longest such run, the others dropped. A label OCR'd out of place
    (a "Цена" in a page's banner, a header read on the wrong line) put a
    column left of the one before it, and the price column's crop then
    ran right to left: every dm page failed with "Coordinate 'right' is
    less than 'left'" (2026-12-03)."""
    cols = [c for c in _COLUMN_ORDER if c in header_cols]
    best: list[list[str]] = []
    for i, col in enumerate(cols):
        chains = [b for j, b in enumerate(best) if header_cols[cols[j]] < header_cols[col]]
        best.append(max(chains, key=len, default=[]) + [col])
    keep = max(best, key=len, default=[])
    return {c: header_cols[c] for c in keep}


def _resolve_column_starts(header_cols: dict[str, int], k: float = 1.0) -> dict[str, int]:
    """Fills in any column whose header label wasn't detected on this page
    by interpolating between neighboring detected columns, scaled by this
    file's own default relative spacing — see module docstring. A column
    past the last detected one (or before the first) keeps its default
    distance from it, so the starts always run left to right."""
    resolved = _in_order(header_cols)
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
        elif prev_col:
            resolved[col] = resolved[prev_col] + round((_DEFAULT_STARTS[col] - _DEFAULT_STARTS[prev_col]) * k)
        elif next_col:
            resolved[col] = max(0, resolved[next_col] - round((_DEFAULT_STARTS[next_col] - _DEFAULT_STARTS[col]) * k))
        else:
            resolved[col] = round(_DEFAULT_STARTS[col] * k)
    return resolved


_SKU_TOKEN_RE = re.compile(r"\W*\d{4,8}\W*")


def column_skus(img: Image.Image, x_left: int, k: float, top: int) -> list[tuple[float, str]]:
    """A digits-only OCR pass over just the SKU column, enlarged 3x:
    [(row y in `img` pixels, sku)]. The page pass reads with the Macedonian
    model, which turns digits into letters (0->О, 3->З); this one can't."""
    x0 = max(0, int(x_left - 8 * k))
    if top >= img.size[1]:
        return []
    col = img.crop((x0, top, int(x0 + 56 * k), img.size[1])).convert("L")
    col = col.resize((col.size[0] * 3, col.size[1] * 3), Image.LANCZOS).point(lambda p: 255 if p > 165 else 0)
    col = ImageOps.expand(col, border=25, fill=255)
    d = pytesseract.image_to_data(col, config="--psm 6 -c tessedit_char_whitelist=0123456789",
                                  output_type=pytesseract.Output.DICT)
    return [((d["top"][i] - 25) / 3 + top, d["text"][i].strip()) for i in range(len(d["text"]))
            if re.fullmatch(r"\d{4,8}", d["text"][i].strip())]


def _dark_text(img: Image.Image) -> Image.Image:
    """Black text on white, with the table's blue row and cell lines gone.
    A grey threshold kept the lines, which run under the prices, and the
    digits-only read then found 1 price on a 50-row page (2026-11-15: the
    dm Bio milk 1.5% at 99 ден., OCR'd as 59 by the page pass, was dropped
    for having no printed price). Apply it after enlarging: masking first
    thins the strokes and 9 reads as 3."""
    r, _g, b = img.convert("RGB").split()
    dark = img.convert("L").point(lambda p: 255 if p < 140 else 0)
    not_blue = ImageChops.subtract(b, r).point(lambda p: 255 if p < 40 else 0)
    return ImageOps.invert(ImageChops.multiply(dark, not_blue))


def column_prices(img: Image.Image, x_left: int, x_right: int, top: int) -> list[tuple[float, float]]:
    """A digits-only OCR pass over just the current-price column, enlarged
    3x: [(row y in `img` pixels, price)]. The page pass misreads ~16% of
    prices ("16" for 145, "5" for 105; 2026-11-08), mostly digits the
    Macedonian model takes for letters. "ден." can't be read with this
    whitelist, so a cell reads as the price and some stray digits after it;
    the first number on the line is the price."""
    if x_right <= x_left or top >= img.size[1]:
        return []  # no column to read (a page without the usual table)
    col = img.crop((max(0, x_left - 6), top, x_right, img.size[1]))
    col = _dark_text(col.resize((col.size[0] * 3, col.size[1] * 3), Image.LANCZOS))
    col = ImageOps.expand(col, border=25, fill=255)
    d = pytesseract.image_to_data(col, config="--psm 6 -c tessedit_char_whitelist=0123456789.,",
                                  output_type=pytesseract.Output.DICT)
    lines: dict[tuple, tuple[int, str]] = {}
    for i, t in enumerate(d["text"]):
        t = t.strip().strip(".,")
        if not re.fullmatch(r"\d{1,3}(?:,\d{3})*(?:\.\d{2})?|\d+(?:\.\d{2})?", t):
            continue
        key = (d["block_num"][i], d["par_num"][i], d["line_num"][i])
        if key not in lines or d["left"][i] < lines[key][0]:
            lines[key] = (d["left"][i], t, d["top"][i])
    out = []
    for _x, t, y in lines.values():
        v = _num(t)
        if v is not None:
            out.append(((y - 25) / 3 + top, v))
    return out


def agreed_sku(page: str | None, column: str | None) -> str | None:
    """Keep a SKU only when the two reads agree; when only one read found
    one, keep it if it has dm's usual six digits. Two different reads
    ("158177"/"188177") mean neither can be trusted."""
    if page and column:
        return page if page == column else None
    one = page or column
    return one if one and len(one) == 6 else None


def _split_pre(pre: str) -> tuple[str, str | None, str]:
    """(description, sku, name) from the text left of the price column: the
    first SKU-shaped token splits the category label from the product name."""
    tokens = pre.split()
    i = next((i for i, tok in enumerate(tokens) if _SKU_RE.search(tok)), None)
    if i is None:
        return "", None, pre
    return " ".join(tokens[:i]), _SKU_RE.search(tokens[i]).group(), " ".join(tokens[i + 1:])


def _strip_rows(img: Image.Image, right: int, top: int, tolerance: int) -> list[tuple[int, str]]:
    """The description/SKU/name strip of a full-size page read on its own:
    [(row y in `img` pixels, text)]. Small print reads far better at 2730 px
    than at 2275 (2026-11-08: SKUs 84 of 84 vs 66 on one page)."""
    if right <= 0 or top >= img.size[1]:
        return []
    d = pytesseract.image_to_data(img.crop((0, top, right, img.size[1])), lang="mkd",
                                  output_type=pytesseract.Output.DICT)
    rows: dict[int, list[tuple[int, str]]] = {}
    for i in range(len(d["text"])):
        token = d["text"][i].strip()
        if not token:
            continue
        y = d["top"][i] + top
        key = next((ry for ry in rows if abs(ry - y) <= tolerance), y)
        rows.setdefault(key, []).append((d["left"][i], token))
    return [(y, " ".join(t for _, t in sorted(toks))) for y, toks in sorted(rows.items())]


def _extract_table_rows(image_bytes: bytes) -> list[dict]:
    big = Image.open(io.BytesIO(image_bytes))
    k = big.size[0] / _BASE_WIDTH
    # The column layout below is tuned on 2275 px pages; a larger page
    # (adapters/dm_mk.py takes "at2400") is read at that size for the table,
    # and at full size only for the description/SKU/name strip
    img = big if k < 1.05 else big.resize((_BASE_WIDTH, round(big.size[1] / k)), Image.LANCZOS)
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

    # full-size reads, mapped back to this page's row positions
    strip, second = [], []
    sku_xs = [data["left"][i] for i in range(n) if data["top"][i] >= _HEADER_BOTTOM
              and data["left"][i] < starts["price"] and _SKU_TOKEN_RE.fullmatch(data["text"][i])]
    if k >= 1.05:
        strip = [(y / k, t) for y, t in _strip_rows(big, int(starts["price"] * k) - 4, round(_HEADER_BOTTOM * k),
                                                      round(_ROW_Y_TOLERANCE * k))]
    if sku_xs:
        second = [(y / k, v) for y, v in column_skus(big, statistics.median(sku_xs) * k, k, round(_HEADER_BOTTOM * k))]
    prices2 = [(y / k, v) for y, v in column_prices(big, int(starts["price"] * k), int(starts["unit_avail"] * k),
                                                     round(_HEADER_BOTTOM * k))]

    def nearest(reads: list[tuple[float, str]], y: int) -> str | None:
        near = [v for ry, v in reads if abs(ry - y) <= _ROW_Y_TOLERANCE + 2]
        return near[0] if len(near) == 1 else None

    out = []
    for row_key in sorted(rows):
        row = rows[row_key]
        cells = {col: " ".join(t for _, t in sorted(row.get(col, []))) for col, _ in columns}

        pre = cells.pop("pre_price")
        full = nearest(strip, row_key)
        description, page_sku, name = _split_pre(full if full else pre)
        if full and not name.strip():
            description, page_sku, name = _split_pre(pre)
        cells["description"], cells["name"] = description, name
        cells["sku"] = agreed_sku(page_sku, nearest(second, row_key))
        cells["price_column"] = nearest(prices2, row_key)

        combined = cells.pop("unit_avail")
        u_tokens = combined.split()
        split_idx = next((i for i, t in enumerate(u_tokens) if "сите" in t or "дроге" in t), None)
        cells["unit_price"] = " ".join(u_tokens[:split_idx] if split_idx is not None else u_tokens)

        out.append(cells)
    return out


_PRICE_OK_RE = re.compile(r"\d")


def _reading_quality(cells: dict, printed: set | None = None) -> tuple:
    """Which of two OCR readings of one row to keep: a price printed on the
    page (when the page text is known), a real price, the page pass's own
    price over the column re-read's, then a name with fewer stray
    characters, then the longer name."""
    name = cells.get("name", "")
    junk = sum(1 for ch in name if not (ch.isalnum() or ch in " .,/-%&+'"))
    price = _num(cells.get("price", ""))
    return (printed is not None and price in printed, price is not None, not cells.get("price_from_column"),
            -junk, len(name))


def dedupe_rows(rows: list[dict], printed: set | None = None) -> list[dict]:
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
        elif _reading_quality(cells, printed) > _reading_quality(by_sku[sku], printed):
            by_sku[sku] = cells
    kept = [by_sku[k] for k in order]
    names = [_clean(c["name"]) for c in kept]
    for cells in no_sku:
        name = _clean(cells["name"])
        if not any(fuzz.partial_ratio(n, name) >= 90 for n in names if n):
            kept.append(cells)
    return kept


_OCR_MEMO: dict[tuple, list[dict]] = {}
_OCR_MEMO_SIZE = 1000  # dm keeps one flyer for days: a range re-parse OCRs each image once


def parse(image_bytes: bytes, printed: set | None = None) -> tuple[list[dict], int]:
    key = (hashlib.sha256(image_bytes).hexdigest(), tuple(sorted(printed)) if printed is not None else None)
    if key not in _OCR_MEMO:
        if len(_OCR_MEMO) >= _OCR_MEMO_SIZE:
            _OCR_MEMO.clear()
        _OCR_MEMO[key] = _parse(image_bytes, printed)[0]
    return [dict(r) for r in _OCR_MEMO[key]], 0


def _parse(image_bytes: bytes, printed: set | None = None) -> tuple[list[dict], int]:
    """Returns (rows, unavailable_count) — see parsers/vero.py's parse()
    docstring for what this reports and why. `unavailable_count` is
    always 0 here — see module docstring for why this parser doesn't gate
    on the availability column."""
    rows = []
    read = _extract_table_rows(image_bytes)
    if printed is not None:
        # the page text says which prices exist: the column re-read wins
        # when only it is printed on the page
        for cells in read:
            first, second = _num(cells["price"]), cells.get("price_column")
            if first not in printed and second in printed:
                cells["price"] = f"{second:.2f}"
                cells["price_from_column"] = True
    for cells in dedupe_rows(read, printed):
        name = _clean(cells["name"])
        price = _num(cells["price"])
        if not name or price is None:
            continue  # can't record a price observation without these
        if is_name_fragment(name):
            continue  # a piece of another row's name, not a product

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


# --- exact names from the Publitas text index (parsers/dm_text.py) ---

_LABEL_RE = re.compile(r"category=([^&]+)&page=(\d+)")
_TEXT_CACHE: dict[str, dict] = {}


def text_label(category: str, part: int) -> str:
    """The archive label of one spreads.json response of a category
    (adapters/dm_mk.py); the parts hold the page texts."""
    return f"text&category={category}&part={part}"


def _page_text(label: str, load) -> "dm_text.PageText | None":
    m = _LABEL_RE.search(label)
    if not m:
        return None
    blobs = []
    while (blob := load(text_label(m.group(1), len(blobs) + 1))) is not None:
        blobs.append(blob)
    if not blobs:
        return None
    key = hashlib.sha256(b"".join(blobs)).hexdigest()
    if key not in _TEXT_CACHE:
        _TEXT_CACHE.clear()  # one category at a time is enough
        _TEXT_CACHE[key] = {"texts": dm_text.page_texts(blobs), "pages": {}}
    entry = _TEXT_CACHE[key]
    page = int(m.group(2))
    if page not in entry["pages"]:
        text = entry["texts"].get(page)
        entry["pages"][page] = dm_text.PageText(text) if text else None
    return entry["pages"][page]


# OCR's price may differ from the previous day's by up to this factor when
# the page text can't confirm it (a real price change); further is a misread
PLAUSIBLE_CHANGE = 2.5


def choose_price(ocr: float, text: tuple[float, float | None] | None, printed: set,
                 previous: float | None) -> tuple[float | None, str]:
    """The price to store for one row, and why (counted in the parse log).

    - OCR and the text's own price for the SKU agree: that price.
    - They disagree: the one matching the product's previous price; else the
      text's when OCR's isn't a selling price printed on the page at all
      (Ariel's "9" against 915); else none that day, since either can be
      the wrong one (the text's cells come out of row order on some pages).
    - No text price for the SKU: OCR's, if it is printed on the page and,
      when there is a previous price, within PLAUSIBLE_CHANGE of it.
    A wrong price is worse than none: a row without one is skipped."""
    if text is not None:
        if ocr == text[0]:
            return ocr, "agree"
        if previous is not None and previous in (ocr, text[0]):
            return previous, "previous"
        if ocr not in printed:
            return text[0], "text"
        return None, "disagree"
    if ocr not in printed:
        return None, "unprinted"
    if previous is not None and not previous / PLAUSIBLE_CHANGE <= ocr <= previous * PLAUSIBLE_CHANGE:
        return None, "implausible"
    return ocr, "ocr"


def parse_with_context(image_bytes: bytes, label: str, load, previous: dict | None = None) -> tuple[list[dict], int]:
    """parse() with the category's archived page text when the day has one
    (`load(label)` gives another file of the same chain-day, or None):
    exact names and SKUs (dm_text.correct_rows), and each row's price
    settled by choose_price() from OCR, the text's own price for the SKU and
    `previous` ({chain_sku: the last stored price}, from parse.py). OCR
    misreads ~5% of prices ("9" for a 915 ден. Ariel, 2026-12-08); of a
    product's two rows the copy with a printed price is kept. Days archived
    before the text files keep plain OCR."""
    page = _page_text(label, load)
    if page is None:
        return parse(image_bytes)
    rows, unavailable = parse(image_bytes, page.prices)
    rows, _how = dm_text.correct_rows(rows, page)
    previous = previous or {}
    kept = []
    for row in rows:
        sku = row.get("chain_sku")
        text = page.price_by_sku.get(sku) if sku else None
        price, why = choose_price(row["price"], text, page.prices, previous.get(sku) if sku else None)
        _PRICE_CHOICES[why] += 1
        if price is None:
            continue
        if price != row["price"]:
            if row.get("regular_price") == row["price"]:
                row["regular_price"] = price
            row["price"] = price
        if text is not None and price == text[0] and text[1] is not None:
            row["unit_price"] = text[1]  # OCR misreads it with the price (3519 for 35.19)
        kept.append(row)
    return kept, unavailable


# how each row's price was settled, for the parse log (parse.py prints it)
_PRICE_CHOICES: Counter = Counter()
parse_with_context.wants_previous = True
parse_with_context.choices = _PRICE_CHOICES


parse.with_context = parse_with_context
