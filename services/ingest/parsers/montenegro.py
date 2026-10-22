"""Montenegro: one page of `/api/products?oe=...` (see adapters/montenegro.py)
into price_observations-shaped dicts.

Fields confirmed live 2026-10-22: `ime` (name, real UTF-8 Cyrillic), `cena`
(integer MKD, the price on the shelf now), `opis` (the chain's category,
e.g. "КУЛЕН СВИНСКИ"), `dostapnost` (availability), `edm` (unit: KOM, KG,
LIT, with stray spellings like "KOM." and "KOM\\"), `tezina` (grams or ml
for one unit). A promotion adds `akciskaCena` (equal to `cena`),
`staraCena` (the regular price), `akcijaOd`/`akcijaDo` (dd.mm.yyyy) and
`akcijaVid` ("Промотивна цена"). `barkod` (barcode, on ~97% of rows) and
`sifra` (the chain's code) go to price_observations.barcode/chain_sku.
"""

import json
from datetime import date


def _date(value) -> date | None:
    try:
        d, m, y = (value or "").strip().split(".")
        return date(int(y), int(m), int(d))
    except (ValueError, TypeError):
        return None


def parse(blob: bytes) -> tuple[list[dict], int]:
    """Returns (rows, unavailable_count) — see parsers/vero.py's parse()."""
    items = json.loads(blob).get("products", [])
    rows = []
    unavailable = 0
    for item in items:
        name = (item.get("ime") or "").strip()
        price = item.get("cena")
        if not name or not isinstance(price, (int, float)) or price <= 0:
            continue
        if not item.get("dostapnost"):
            unavailable += 1
            continue
        old = item.get("staraCena")
        is_promo = isinstance(old, (int, float)) and old > price
        rows.append(
            {
                "raw_string": name,
                "price": float(price),
                "unit_price": None,
                "description": (item.get("opis") or "").strip() or None,
                "is_promo": is_promo,
                "regular_price": float(old) if is_promo else float(price),
                "discount_pct": round((1 - price / old) * 100, 2) if is_promo else None,
                "promo_start": _date(item.get("akcijaOd")) if is_promo else None,
                "promo_end": _date(item.get("akcijaDo")) if is_promo else None,
                "in_stock": True,
                "barcode": (item.get("barkod") or "").strip() or None,
                "chain_sku": (item.get("sifra") or "").strip() or None,
            }
        )
    return rows, unavailable
