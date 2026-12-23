"""Reptil: one page of marketonline.mk's WooCommerce Store API (see
adapters/reptil.py) into price_observations-shaped dicts.

Prices are strings in minor units, with the number of decimals beside them
("76900", 2 = 769 ден.). A promotion is a price below `regular_price`; the
API gives no promotion dates. Names carry HTML entities ("&#8211;").
`sku` is the shop's own code, not a barcode. Categories come as an unordered
list, joined as they are into `description`.
"""

import json
from html import unescape


def _num(value, minor_unit: int) -> float | None:
    try:
        return int(value) / 10**minor_unit
    except (TypeError, ValueError):
        return None


def parse(blob: bytes) -> tuple[list[dict], int]:
    """Returns (rows, unavailable_count): see parsers/vero.py's parse()."""
    rows = []
    unavailable = 0
    for item in json.loads(blob):
        prices = item.get("prices") or {}
        minor_unit = prices.get("currency_minor_unit", 2)
        name = " ".join(unescape(item.get("name") or "").split())
        price = _num(prices.get("price"), minor_unit)
        if not name or not price or price < 0:
            continue
        if not item.get("is_in_stock"):
            unavailable += 1
            continue
        regular = _num(prices.get("regular_price"), minor_unit)
        is_promo = regular is not None and regular > price
        categories = [unescape(c["name"]).strip() for c in item.get("categories") or []]
        rows.append(
            {
                "raw_string": name,
                "price": price,
                "unit_price": None,
                "description": ", ".join(categories) or None,
                "is_promo": is_promo,
                "regular_price": regular if is_promo else price,
                "discount_pct": round((1 - price / regular) * 100, 2) if is_promo else None,
                "promo_start": None,
                "promo_end": None,
                "in_stock": True,
                "chain_sku": (item.get("sku") or "").strip() or None,
            }
        )
    return rows, unavailable
