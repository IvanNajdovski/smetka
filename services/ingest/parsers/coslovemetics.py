"""Coslovemetics: one page of the WooCommerce Store API (see
adapters/coslovemetics.py) into price rows.

Fields confirmed live 2026-12-19: `prices.price` is what a customer pays now
(the sale price while `on_sale`), `prices.regular_price` the price without
it; both are strings in minor units (`currency_minor_unit` 0 for MKD, so
"1511" = 1511 ден). `sku` is the EAN on ~85% of products and the shop's own
code otherwise. `is_in_stock` false rows are dropped like every chain's
unavailable rows. A page past the visible products is `[]`.
"""

import html
import json
import re

from parsers import UnreadableStoreFile

_EAN_RE = re.compile(r"\d{8,14}")
_CYRILLIC_RE = re.compile(r"[\u0400-\u04ff]")
# categories that aren't a product type: Latin ones are brands, these are skin types and shop sections
_NOT_A_KIND = {"НОВИТЕТИ", "СЕТОВИ", "НОРМАЛНА", "КОМБИНИРАНА", "МРСНА", "СУВА", "ЧУВСТВИТЕЛНА",
               "ТИП НА КОЖА", "НЕГА ЗА КОЖА И КОСА", "БРЕНДОВИ", "ЗДЕЛКА + ПОДАРОК", "АКСЕСОАРИ"}


def _num(amount, minor_unit) -> float | None:
    """Store API amount ("1511", minor unit 0; "151100", minor unit 2) to denars."""
    if amount in (None, ""):
        return None
    try:
        return int(str(amount)) / 10 ** int(minor_unit or 0)
    except ValueError:
        return None


def parse(blob: bytes) -> tuple[list[dict], int]:
    try:
        items = json.loads(blob)
    except ValueError as e:
        raise UnreadableStoreFile(f"not JSON: {e}") from e
    if not isinstance(items, list):
        raise UnreadableStoreFile(f"expected a product list, got {type(items).__name__}")
    rows: list[dict] = []
    unavailable = 0
    for item in items:
        name = re.sub(r"\s+", " ", html.unescape(item.get("name") or "")).strip()  # "&amp;", "&#8211;"
        prices = item.get("prices") or {}
        minor = prices.get("currency_minor_unit", 0)
        price = _num(prices.get("price"), minor)
        if not name or price is None:
            continue
        if not price and not (item.get("sku") or "").strip():
            continue  # ~90 empty drafts named "Производ": no SKU, price 0, no category (2026-12-19)
        if not item.get("is_in_stock"):
            unavailable += 1
            continue
        regular = _num(prices.get("regular_price"), minor) or price
        is_promo = bool(item.get("on_sale")) and price < regular
        sku = (item.get("sku") or "").strip()
        categories = [html.unescape(c.get("name", "")).strip() for c in item.get("categories") or []]
        # the shop's product type ("КРЕМИ", "МАСКИ"), for the description like Montenegro's `opis`
        kind = next((c for c in categories if _CYRILLIC_RE.search(c) and c.upper() not in _NOT_A_KIND), None)
        rows.append({
            "raw_string": name,
            "price": price,
            "unit_price": None,
            "description": kind,
            "is_promo": is_promo,
            "regular_price": regular,
            "discount_pct": round((1 - price / regular) * 100, 2) if is_promo else None,
            "promo_start": None,
            "promo_end": None,
            "in_stock": True,
            "barcode": sku if _EAN_RE.fullmatch(sku) else None,
            "chain_sku": sku or None,
        })
    return rows, unavailable
