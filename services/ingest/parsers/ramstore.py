"""Ramstore: parses the single giant per-store price-list HTML table
(pandas.read_html, same mechanism as parsers/vero.py — no pagination, one
table, one page) into price_observations-shaped dicts.

Column layout confirmed live 2026-08-28 against a real archived page. Same
legally-mandated column set as Vero/KAM, but a third distinct formatting
scheme: unit price is "100 ГР: =16.11ДЕН" (colon before "="), the
promo/discount price and percentage are merged into one cell
("119.00 -9.85%", space-separated — different from KAM's newline-separated
merge), and the promo period is "dd.mm.yyyy - dd.mm.yyyy" (dots, not
Vero's slashes or KAM's "до"). Also carries a "ПОЕНИ" (loyalty points)
column with no equivalent in price_observations — not stored, chain-specific.
"""

import io
import re
from datetime import date, datetime

import pandas as pd

_NUM_RE = re.compile(r"[\d.,]+")
_UNIT_PRICE_RE = re.compile(r"=\s*([\d.,]+)")
_DISCOUNT_PRICE_PCT_RE = re.compile(r"([\d.,]+)\s*-([\d.,]+)\s*%")


def _clean(value) -> str | None:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    return str(value).strip() or None


def _num(value) -> float | None:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    m = _NUM_RE.search(str(value).replace(",", "."))
    return float(m.group()) if m else None


def _unit_price(value) -> float | None:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    m = _UNIT_PRICE_RE.search(str(value).replace(",", "."))
    return float(m.group(1)) if m else None


def _discount_pct(value) -> float | None:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    m = _DISCOUNT_PRICE_PCT_RE.search(str(value).replace(",", "."))
    return float(m.group(2)) if m else None


def _split_period(value) -> tuple[date | None, date | None]:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None, None
    parts = str(value).split("-")
    if len(parts) != 2:
        return None, None
    try:
        return (
            datetime.strptime(parts[0].strip(), "%d.%m.%Y").date(),
            datetime.strptime(parts[1].strip(), "%d.%m.%Y").date(),
        )
    except ValueError:
        return None, None


def parse(html: bytes) -> tuple[list[dict], int]:
    """Returns (rows, unavailable_count) — see parsers/vero.py's parse()
    docstring for what this reports and why."""
    tables = [t for t in pd.read_html(io.BytesIO(html)) if t.shape[1] >= 8]
    if not tables:
        return [], 0
    df = max(tables, key=lambda t: t.shape[1])

    rows = []
    unavailable = 0
    for _, r in df.iterrows():
        name = str(r.get("НАЗИВ НА ПРОИЗВОД", "")).strip()
        price = _num(r.get("ПРОДАЖНА ЦЕНА"))
        if not name or price is None:
            continue  # can't record a price observation without these
        if str(r.get("ДОСТАПНОСТ НА ПРОИЗВОД", "")).strip() != "ДА":
            unavailable += 1
            continue
        promo_type = r.get("ТИП НА АКЦИЈА")
        promo_start, promo_end = _split_period(r.get("ВРЕМЕТРАЕЊЕ НА АКЦИЈА"))
        has_promo_type = isinstance(promo_type, str) and promo_type.strip() != ""
        rows.append(
            {
                "raw_string": name,
                "price": price,
                # chain-provided, inconsistent unit basis and sometimes just
                # wrong — see parsers/vero.py's same caveat
                "unit_price": _unit_price(r.get("ЕДИНЕЧНА ЦЕНА")),
                "description": _clean(r.get("ОПИС НА ПРОИЗВОД")),
                "is_promo": has_promo_type or promo_start is not None,
                "regular_price": _num(r.get("РЕДОВНА ЦЕНА")),
                "discount_pct": _discount_pct(r.get("ЦЕНА СО ПОПУСТ")),
                "promo_start": promo_start,
                "promo_end": promo_end,
                "in_stock": True,  # already filtered to available items above
            }
        )
    return rows, unavailable
