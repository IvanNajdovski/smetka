"""Eurofarm: parses one page of the `akcija.php` JSON product API (see
adapters/eurofarm.py) into price_observations-shaped dicts.

Field shape confirmed live 2026-09-18 against real data. `kolicina` (stock
quantity) is the only availability signal this API exposes — no explicit
in-stock boolean the way other chains have — so `kolicina <= 0` is treated
as unavailable, same "no price observation without real availability"
discipline as every other parser here.

**`kategorija_ime` sometimes concatenates two category names with no
separator** (e.g. `"Дигестивен трактГасови и Грчеви, Дигестивен тракт"` —
confirmed present in the raw source JSON itself, not introduced by this
parser) — stored as-is in `description`, same "don't clean up what the
source itself gives you" approach every other parser here takes.
"""

import json


def _num(value) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def parse(blob: bytes) -> tuple[list[dict], int]:
    """Returns (rows, unavailable_count) — see parsers/vero.py's parse()
    docstring for what this reports and why."""
    payload = json.loads(blob)
    items = payload.get("proizvodi", {}).get("data", [])

    rows = []
    unavailable = 0
    for item in items:
        name = (item.get("naslov_mk") or "").strip()
        regular_price = _num(item.get("cena"))
        if not name or regular_price is None:
            continue  # can't record a price observation without these

        quantity = _num(item.get("kolicina")) or 0
        if quantity <= 0:
            unavailable += 1
            continue

        action_price = _num(item.get("acena"))
        is_promo = action_price is not None and 0 < action_price < regular_price
        price = action_price if is_promo else regular_price
        discount_pct = round((1 - price / regular_price) * 100, 2) if is_promo and regular_price else None

        rows.append(
            {
                "raw_string": name,
                "price": price,
                "unit_price": None,  # not exposed by this API
                "description": (item.get("kategorija_ime") or "").strip() or None,
                "is_promo": is_promo,
                "regular_price": regular_price,
                "discount_pct": discount_pct,
                "promo_start": None,  # not exposed by this API
                "promo_end": None,
                "in_stock": True,  # already filtered to available items above
            }
        )
    return rows, unavailable
