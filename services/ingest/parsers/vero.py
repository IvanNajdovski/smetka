"""Vero: parses a per-store-page price-list HTML table (pandas.read_html)
into price_observations-shaped dicts.

Column layout confirmed live 2026-08-28 against a real archived page —
adapted from a pre-repo scrape script's COLS/normalise() (since removed),
but note the real header text has single spaces
("Продажна цена (со ДДВ)"), not that script's double/triple-space variants —
whichever version of the site generated those, match against a real archived
blob if this stops matching again rather than guessing.
"""

import io
import re
from datetime import date, datetime

import pandas as pd

_NUM_RE = re.compile(r"[\d.,]+")


def _clean(value) -> str | None:
    # pandas NaN str()'s to the literal string "nan" — never bool()/compare
    # a pandas cell without this check first (see parsers/stokomak.py's
    # is_promo bug, caught the hard way)
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    return str(value).strip() or None


def _num(value) -> float | None:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    m = _NUM_RE.search(str(value).replace(",", "."))
    return float(m.group()) if m else None


def _split_period(value) -> tuple[date | None, date | None]:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None, None
    parts = str(value).split("-")
    if len(parts) != 2:
        return None, None
    try:
        return (
            datetime.strptime(parts[0].strip(), "%d/%m/%Y").date(),
            datetime.strptime(parts[1].strip(), "%d/%m/%Y").date(),
        )
    except ValueError:
        return None, None


def parse(html: bytes) -> tuple[list[dict], int]:
    """Returns (rows, unavailable_count). Vero's "Достапност" column is kept
    as in_stock but no longer filters rows (user decision 2026-11-03): Vero
    marks products "Не" that its stores do have on the shelf (Gala and
    Granny Smith at Веро 9 on 2026-11-03), so dropping them lost real
    products, and an item always marked "Не" never reached raw_products at
    all. Readers that show "where to buy" must not treat Vero's in_stock =
    false as "not sold". The 2026-09-01 drop-unavailable rule still holds
    for the other chains (Spar's ~4M "unavailable" rows a day really are
    items a store doesn't carry). unavailable_count counts the "Не" rows."""
    tables = [t for t in pd.read_html(io.BytesIO(html)) if t.shape[1] >= 8]
    if not tables:
        return [], 0
    df = max(tables, key=lambda t: t.shape[1])  # the price table is the widest one on the page

    rows = []
    unavailable = 0
    for _, r in df.iterrows():
        name = str(r.get("Назив на стока", "")).strip()
        price = _num(r.get("Продажна цена (со ДДВ)"))
        if not name or price is None:
            continue  # can't record a price observation without these
        available = str(r.get("Достапност во продажен објект", "")).strip() == "Да"
        if not available:
            unavailable += 1
        promo_start, promo_end = _split_period(
            r.get("Времетраење на промоција или попуст")
        )
        rows.append(
            {
                "raw_string": name,
                "price": price,
                # chain-provided, inconsistent unit basis (g/piece/etc.) and
                # sometimes just wrong — never trust this for real unit-price
                # comparison, that's the later size-parsing pipeline's job
                # (docs/SPEC.md §4), keep it only as a rough reference
                "unit_price": _num(r.get("Единечна цена")),
                "description": _clean(r.get("Опис на стока")),
                "is_promo": promo_start is not None,
                "regular_price": _num(r.get("Редовна цена (со ДДВ)")),
                "discount_pct": _num(r.get("Попуст (%)")),
                "promo_start": promo_start,
                "promo_end": promo_end,
                "in_stock": available,  # Vero's own flag, unreliable: see the docstring
            }
        )
    return rows, unavailable
