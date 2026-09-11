"""Spar: parses one JSON products page (see adapters/spar.py) into
price_observations-shaped dicts.

Field shape confirmed live 2026-09-01 against real data (per-item id/name/
category/available/unit/sale/regular/discount_price/discount/action/date).
"""

import json
from datetime import date, datetime

# 7-bit "YUSCII" (JUS I.B1.002-style) ASCII substitution table, confirmed
# live against real Spar store/product names — see adapters/spar.py's own
# module docstring for the worked examples this table was built from
# ("^ORAPI MA[KI" -> "ЧОРАПИ МАШКИ", "Peh~evo" -> "Пехчево", "Radovi{" ->
# "Радовиш", "@ENSKI" -> "ЖЕНСКИ"). Only the letters actually observed in
# real data are mapped — extend if a future real example needs one not
# covered here, don't guess the rest of the JUS table blind.
_YUSCII_TABLE = str.maketrans(
    {
        "@": "Ж",
        "`": "ж",
        "[": "Ш",
        "{": "ш",
        "^": "Ч",
        "~": "ч",
    }
)


def _decode_name(raw: str) -> str:
    return raw.translate(_YUSCII_TABLE)


def _num(value) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(str(value).replace(",", ""))
    except ValueError:
        return None


def _split_period(value: str | None) -> tuple[date | None, date | None]:
    # "2026-08-04 - 2026-09-05", or "-" when there's no active promo window
    if not value or value == "-":
        return None, None
    parts = value.split(" - ")
    if len(parts) != 2:
        return None, None
    try:
        return (
            datetime.strptime(parts[0].strip(), "%Y-%m-%d").date(),
            datetime.strptime(parts[1].strip(), "%Y-%m-%d").date(),
        )
    except ValueError:
        return None, None


def parse(blob: bytes) -> tuple[list[dict], int]:
    """Returns (rows, unavailable_count) — see parsers/vero.py's parse()
    docstring for what this reports and why."""
    payload = json.loads(blob)
    rows = []
    unavailable = 0
    for item in payload.get("data", []):
        # confirmed live: no server-side availability filter exists on this
        # API (adapters/spar.py's docstring) — filtered here instead, per
        # the same real duplicate-with-a-stale-entry case documented there
        # (a wrong-sized "PIVO SKOPSKO 1.5L" available=0 alongside the
        # correct "PIVO SKOPSKO 1.35L" available=1) — including the
        # unavailable duplicate would just feed a second, wrong product
        # into matching for no benefit; Vero's own price_observations.
        # in_stock column exists for exactly this "don't recommend an
        # out-of-stock item" reason, but here the unavailable rows are
        # confirmed-stale duplicates rather than a real temporary
        # out-of-stock signal worth preserving, so they're dropped outright
        # rather than kept with in_stock=False.
        if str(item.get("available")) != "1":
            unavailable += 1
            continue

        name = _decode_name(item.get("name") or "")
        price = _num(item.get("discount_price"))
        if not name or price is None:
            continue

        regular_price = _num(item.get("regular"))
        discount_pct = _num(item.get("discount"))
        promo_start, promo_end = _split_period(item.get("date"))

        rows.append(
            {
                "raw_string": name,
                "price": price,
                # no separate per-unit price field on this platform (unlike
                # most other chains here) — "unit" in the raw payload is
                # inconsistent/unclear (confirmed live it doesn't reliably
                # divide out to price/size the way a real unit price
                # should), so left unset rather than guessed
                "unit_price": None,
                # category is machine-translated into broken English on
                # this platform, not real Macedonian category text (see
                # adapters/spar.py's own docstring for real examples) —
                # deliberately NOT passed through as description the way
                # every other chain's raw category text is; it would only
                # feed noise into categorize.py's classification pass
                "description": None,
                "is_promo": bool(discount_pct) and discount_pct > 0,
                "regular_price": regular_price,
                "discount_pct": discount_pct if discount_pct else None,
                "promo_start": promo_start,
                "promo_end": promo_end,
                "in_stock": True,  # already filtered to available == "1" above
            }
        )
    return rows, unavailable
