"""Zegin: parses a per-branch PDF price list (pdfplumber table extraction)
into price_observations-shaped dicts — same technique as parsers/kam.py,
but see adapters/zegin.py's module docstring for the real, confirmed
format differences (slash-separated promo dates, bare "15%" discount cell,
header not repeated on every page, no unit-price prefix to strip).

Table columns by index (9, no real header names once the header rows are
skipped):
    0 name, 1 price, 2 unit_price, 3 description, 4 in_stock,
    5 regular_price, 6 discount_pct, 7 promo_type, 8 promo_period
"""

import io
import re
from datetime import date, datetime

import pdfplumber

_NUM_RE = re.compile(r"[\d.,]+")
_DISCOUNT_RE = re.compile(r"([\d.,]+)\s*%")


def _num(text) -> float | None:
    if not text:
        return None
    m = _NUM_RE.search(str(text).replace(",", "."))
    return float(m.group()) if m else None


def _clean(text) -> str:
    return re.sub(r"\s+", " ", (text or "")).strip()


def _split_period(text) -> tuple[date | None, date | None]:
    parts = _clean(text).split(" до ")
    if len(parts) != 2:
        return None, None
    try:
        return (
            datetime.strptime(parts[0].strip(), "%d/%m/%Y").date(),
            datetime.strptime(parts[1].strip(), "%d/%m/%Y").date(),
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
                        continue  # repeated header row (not every page has one), or a blank spacer row
                    name = _clean(row[0])
                    price = _num(row[1])
                    if not name or price is None:
                        continue  # can't record a price observation without these
                    if _clean(row[4]) != "ДА":
                        unavailable += 1
                        continue
                    promo_start, promo_end = _split_period(row[8])
                    discount_match = _DISCOUNT_RE.search(_clean(row[6]))
                    # the name column is cut at ~18 characters, so it isn't
                    # unique: "DR.THEISS LACALUT" covers 36 products, and
                    # (store, raw_string, day) kept one price per group
                    # (2026-10-28). The description holds the fuller name.
                    desc = _clean(row[3])
                    key = desc if desc and len(desc) > len(name) else name
                    rows.append(
                        {
                            "raw_string": key,
                            "price": price,
                            "unit_price": _num(row[2]),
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
