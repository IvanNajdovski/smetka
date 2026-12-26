"""Amaro: identical column layout and formatting to Stokomak (same
proverkanaceni.mk platform — see adapters/amaro.py), and the web shop backup
used while that price list is down.

A shop product becomes a row only when data/amaro_shop_matches.tsv maps it to
a price-list listing; the row carries that listing's text, so it needs no new
silver or gold and never makes a duplicate. It goes to the stores that had the
listing on their last price list. Amaro prices are the same at every store
(3,780 of 3,786 listings on 2026-12-21) and the shop's sale prices equalled
the list's on all 56 matched promotions."""

import json
from functools import cache
from pathlib import Path

from parsers import UnreadableStoreFile, coslovemetics
from parsers.stokomak import parse as _parse_list

MATCHES = Path(__file__).resolve().parents[1] / "data" / "amaro_shop_matches.tsv"


@cache
def shop_matches() -> dict[int, tuple[str, frozenset[str]]]:
    """Shop product id -> (listing text, external ids of its stores)."""
    lines = [l for l in MATCHES.read_text().splitlines() if l and not l.startswith("#")]
    out = {}
    for line in lines[1:]:  # header
        shop_id, _name, raw, stores = line.split("\t")
        out[int(shop_id)] = (raw, frozenset(stores.split(",")))
    return out


def shop_stores() -> list[str]:
    return sorted({s for _, stores in shop_matches().values() for s in stores}, key=int)


def parse(blob: bytes) -> tuple[list[dict], int]:
    return _parse_list(blob)


def with_context(blob: bytes, label: str, load) -> tuple[list[dict], int]:
    """`store=3&page=1` is a price list page; `store=3&shop=11` stands for
    store 3 on a backup day, its products in the 11 `shop&page=N` files."""
    fields = dict(part.split("=", 1) for part in label.split("&") if "=" in part)
    if "shop" not in fields:
        return _parse_list(blob)
    rows, unavailable = [], 0
    for page in range(1, int(fields["shop"]) + 1):
        content = load(f"shop&page={page}")
        if content is None:  # a missing page would read as "no longer sold"
            raise UnreadableStoreFile(f"web shop page {page} is missing")
        try:
            items = json.loads(content)
        except ValueError as e:
            raise UnreadableStoreFile(f"web shop page {page} is not JSON: {e}") from e
        if not isinstance(items, list):
            raise UnreadableStoreFile(f"web shop page {page} is not a product list")
        for item in items:
            raw, stores = shop_matches().get(item.get("id"), (None, ()))
            if fields["store"] not in stores:
                continue
            found, gone = coslovemetics.parse(json.dumps([item]).encode())  # same Store API
            unavailable += gone
            # the shop's own codes and categories aren't the price list's
            rows += [{**r, "raw_string": raw, "description": None, "barcode": None, "chain_sku": None} for r in found]
    return rows, unavailable


parse.with_context = with_context

__all__ = ["parse"]
