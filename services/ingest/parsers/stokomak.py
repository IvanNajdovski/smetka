"""Stokomak: parses a paginated price-list HTML table (pandas.read_html,
one page per blob — see adapters/stokomak.py) into price_observations-shaped
dicts.

Column layout confirmed live 2026-08-28. Same legally-mandated column set as
every other chain, but formatted like KAM specifically: prices carry a
literal "ден." suffix, unit price is "{qty} {unit} = {value} ден.", the
promo/discount price and percentage are merged into one cell
("22 ден. Попуст:19%"), and the promo period is "dd.mm.yyyy до dd.mm.yyyy" —
reuses parsers/kam.py's exact regexes rather than redefining them, since
they're not chain-specific once the format matches.
"""

import io
import re
from datetime import date, datetime

import pandas as pd
from lxml import etree

_NUM_RE = re.compile(r"[\d.,]+")
_UNIT_PRICE_RE = re.compile(r"=\s*([\d.,]+)")
_DISCOUNT_RE = re.compile(r"Попуст:\s*([\d.,]+)\s*%")


def _clean(value) -> str:
    # pandas NaN str()'s to the literal string "nan", which is truthy —
    # never do bool(str(value)) without this check first
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    return str(value).strip()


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


def _split_period(value) -> tuple[date | None, date | None]:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None, None
    parts = str(value).split(" до ")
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
    docstring for what this reports and why. Reused by parsers/zito.py."""
    # lxml only: when it finds no table, read_html's default falls back to
    # bs4+html5lib (not installed) and fails with "Import html5lib failed",
    # which hid the real problem: a page with no table (see archiver.COMPLETE)
    try:
        found = pd.read_html(io.BytesIO(html), flavor="lxml")
    except (ValueError, etree.XMLSyntaxError) as e:  # "No tables found" / empty body
        raise ValueError(f"no price table in page ({len(html)} bytes)") from e
    tables = [t for t in found if t.shape[1] >= 8]
    if not tables:
        return [], 0
    df = max(tables, key=lambda t: t.shape[1])
    # header is a 2-row MultiIndex (a "Промотивна или попустна цена" group
    # header spans 3 sub-columns) — flatten to just the sub-column names,
    # same shape as parsers/vero.py's single-row header, nothing to preserve
    # from the group label itself
    df.columns = [c[-1] if isinstance(c, tuple) else c for c in df.columns]

    rows = []
    unavailable = 0
    for _, r in df.iterrows():
        name = _clean(r.get("Назив на стока-производ"))
        price = _num(r.get("Продажна цена"))
        if not name or price is None:
            continue  # can't record a price observation without these
        if _clean(r.get("Достапност во продажен објект")) != "Да":
            unavailable += 1
            continue
        promo_start, promo_end = _split_period(r.get("Времетраење на промоција"))
        discount_match = _DISCOUNT_RE.search(_clean(r.get("Цена со попуст")))
        rows.append(
            {
                "raw_string": name,
                "price": price,
                # chain-provided, inconsistent unit basis and sometimes just
                # wrong — see parsers/vero.py's same caveat, applies here too
                "unit_price": _unit_price(r.get("Единечна цена")),
                "description": _clean(r.get("Опис на стока")) or None,
                "is_promo": bool(_clean(r.get("Вид на продажно поттикнување")))
                or promo_start is not None,
                "regular_price": _num(r.get("Редовна цена")),
                "discount_pct": float(discount_match.group(1)) if discount_match else None,
                "promo_start": promo_start,
                "promo_end": promo_end,
                "in_stock": True,  # already filtered to available items above
            }
        )
    return rows, unavailable
