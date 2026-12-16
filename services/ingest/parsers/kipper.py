"""Kipper: parses the JSON response from the admin-ajax.php DataTables
endpoint (adapters/kipper.py) into price_observations-shaped dicts.

By far the cleanest source so far — real JSON, ISO dates, no regex needed
for dates. Verified live 2026-08-28 against a real store (1,884 products,
including real promo and non-promo rows).

Field mapping (source -> ours), confirmed live:
    product_name              -> raw_string
    product_price              -> price (the current/selling price, same
                                  pattern as every other chain: already
                                  reflects any active discount)
    product_price_normal       -> regular_price
    product_price_discount_percentage ("-14%" or null) -> discount_pct
    product_price_weight       -> unit_price — same "chain-provided,
                                  computed off the *discounted* price, don't
                                  trust it" caveat as every other chain
                                  (verified: 25den/30g discounted matches
                                  the 833 den/kg shown, not the 966 a
                                  regular-price basis would give)
    product_status ("D" so far, always) -> in_stock — unverified what a
                                  false/out-of-stock value looks like, this
                                  chain's feed may simply omit those rows
                                  rather than flag them
    promotion_datetime_from/to (ISO "YYYY-MM-DD" or null) -> promo_start/end
    product_subgroup           -> description (a real category, e.g. "ОРИЗ")
"""

import json

from parsers import UnreadableStoreFile
from datetime import date


def _num(value) -> float | None:
    if value is None:
        return None
    try:
        return float(str(value).replace(",", "."))
    except ValueError:
        return None


def _discount_pct(value: str | None) -> float | None:
    if not value:
        return None
    return _num(value.replace("%", "").replace("-", ""))


def _iso_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def parse(response_body: bytes) -> tuple[list[dict], int]:
    """Returns (rows, unavailable_count) — see parsers/vero.py's parse()
    docstring for what this reports and why. Still genuinely unverified
    what a non-"D" product_status means (this file's own docstring above
    already flags that), but filtering on it is correct either way: if it
    does mean "in stock," this is exactly the intended policy; if this
    chain's feed simply never emits a non-"D" row at all, this filter is a
    no-op and unavailable_count stays 0."""
    try:
        payload = json.loads(response_body)
    except ValueError as e:  # an empty body or an HTML error page (2026-12-16)
        raise UnreadableStoreFile(f"not JSON: {response_body[:80]!r}") from e
    if not isinstance(payload, dict):
        raise UnreadableStoreFile(f"not a DataTables answer: {response_body[:80]!r}")
    rows = []
    unavailable = 0
    for item in payload.get("data", []):
        name = (item.get("product_name") or "").strip()
        price = _num(item.get("product_price"))
        if not name or price is None:
            continue  # can't record a price observation without these
        if item.get("product_status") != "D":
            unavailable += 1
            continue
        promo_start = _iso_date(item.get("promotion_datetime_from"))
        promo_end = _iso_date(item.get("promotion_datetime_to"))
        rows.append(
            {
                "raw_string": name,
                "price": price,
                "unit_price": _num(item.get("product_price_weight")),
                "description": (item.get("product_subgroup") or "").strip() or None,
                "is_promo": promo_start is not None,
                "regular_price": _num(item.get("product_price_normal")),
                "discount_pct": _discount_pct(item.get("product_price_discount_percentage")),
                "promo_start": promo_start,
                "promo_end": promo_end,
                "in_stock": True,  # already filtered to available items above
            }
        )
    return rows, unavailable
