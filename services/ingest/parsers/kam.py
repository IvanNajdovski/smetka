"""KAM: parses a per-store PDF price list (pdfplumber table extraction)
into price_observations-shaped dicts.

Column layout confirmed live 2026-08-28 against a real archived PDF (162
pages, one table per page, the same 2-row header repeated on every page —
must be skipped per page, not just once). Same legally-mandated column set
as Vero (docs/SPEC.md's Consumer Protection Law amendment) but formatted
differently: KAM merges the promo price and discount % into one cell
("Цена со попуст\nПопуст(%)", newline-joined, discount line optional)
instead of Vero's two separate columns, prices carry a literal "ден."
suffix instead of Vero's bare numbers, and the promo period is
"dd.mm.yyyy до dd.mm.yyyy" instead of Vero's "dd/mm/yyyy - dd/mm/yyyy".

Table columns by index (pdfplumber gives 9, no header names — the merged
group header spans indices 6-8):
    0 name, 1 price, 2 unit_price, 3 description, 4 in_stock,
    5 regular_price, 6 promo_price[+discount line], 7 promo_type, 8 promo_period

**Column 3 ("Опис на стока") is not a category here** — confirmed live it's
actually a reformatted restatement of the product name (brand + descriptor,
no size), e.g. row[0]="ЛАЈБИЦИ СЛИБО ДИЕТ 250Г" pairs with
row[3]="СИЛБО ЛАЈБИЦИ ДИЕТ". Every other chain's equivalent column is a
real category ("СВЕЖ ЗЕЛЕНЧУК", "ОРИЗ") — KAM is the outlier. Still stored
as `description` (needed regardless, for audit/blocking), but don't expect
it to group unrelated products the way the other chains' do.
"""

import io
import re
from datetime import date, datetime

import pdfplumber

_NUM_RE = re.compile(r"[\d.,]+")
_DISCOUNT_RE = re.compile(r"Попуст:\s*([\d.,]+)\s*%")
# unit-price cells read "100 гр = 9.20\nден." — the leading "100" is the
# quantity basis, not the price; _num() alone would grab it by mistake
_UNIT_PRICE_RE = re.compile(r"=\s*([\d.,]+)")


# KAM groups thousands with a period: "1.199ден." is 1199 den, not 1.199
# (found 2026-09-30 — Jameson 0.7L stored as 1.20 den next to its own
# "1 мл = 1712.85" unit price; 5,388 observations). A 3-digit group after
# the period is thousands; "59.50" stays a decimal.
_THOUSANDS_RE = re.compile(r"^\d{1,3}(\.\d{3})+$")


def _num(text) -> float | None:
    if not text:
        return None
    m = _NUM_RE.search(str(text).replace(",", "."))
    if not m:
        return None
    s = m.group().rstrip(".")
    if _THOUSANDS_RE.match(s):
        s = s.replace(".", "")
    return float(s)


def _unit_price(text) -> float | None:
    if not text:
        return None
    m = _UNIT_PRICE_RE.search(str(text).replace(",", "."))
    return float(m.group(1)) if m else None


def _clean(text) -> str:
    return re.sub(r"\s+", " ", (text or "")).strip()


def _split_period(text) -> tuple[date | None, date | None]:
    parts = _clean(text).split(" до ")
    if len(parts) != 2:
        return None, None
    try:
        return (
            datetime.strptime(parts[0].strip(), "%d.%m.%Y").date(),
            datetime.strptime(parts[1].strip(), "%d.%m.%Y").date(),
        )
    except ValueError:
        return None, None


def parse(pdf_bytes: bytes) -> tuple[list[dict], int]:
    """Returns (rows, unavailable_count) — see parsers/vero.py's parse()
    docstring for what this reports and why."""
    rows = []
    unavailable = 0
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                for row in table:
                    if len(row) < 9 or not row[0] or "Назив" in row[0]:
                        continue  # repeated header row, or a blank spacer row
                    name = _clean(row[0])
                    price = _num(row[1])
                    if not name or price is None:
                        continue  # can't record a price observation without these
                    if _clean(row[4]) != "Да":
                        unavailable += 1
                        continue
                    promo_start, promo_end = _split_period(row[8])
                    discount_match = _DISCOUNT_RE.search(_clean(row[6]))
                    rows.append(
                        {
                            "raw_string": name,
                            "price": price,
                            # chain-provided, inconsistent unit basis and
                            # sometimes just wrong — see parsers/vero.py's
                            # same caveat, applies here too
                            "unit_price": _unit_price(row[2]),
                            "description": _clean(row[3]) or None,
                            "is_promo": bool(_clean(row[7])) or promo_start is not None,
                            "regular_price": _num(row[5]),
                            "discount_pct": float(discount_match.group(1))
                            if discount_match
                            else None,
                            "promo_start": promo_start,
                            "promo_end": promo_end,
                            "in_stock": True,  # already filtered to available items above
                        }
                    )
    return rows, unavailable
