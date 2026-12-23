"""Reptil's WooCommerce Store API. Products are real ones from
marketonline.mk, 2026-12-23, cut down to the fields the parser reads."""

import json

import httpx

from adapters import reptil as adapter
from parsers import reptil as parser


def product(sku, name, price, regular, in_stock, *categories):
    return {
        "sku": sku, "name": name, "is_in_stock": in_stock,
        "prices": {"price": price, "regular_price": regular, "currency_minor_unit": 2},
        "categories": [{"name": c} for c in categories],
    }


def parse(*products):
    return parser.parse(json.dumps(products).encode())


def test_plain_row():
    rows, unavailable = parse(product("3782", "Meggle Gastro &#8211; Кајмак реф. 1kg", "76900", "76900", True,
                                      "Крем сир, кајмак", "Млечни производи"))
    assert unavailable == 0
    [row] = rows
    assert row["raw_string"] == "Meggle Gastro – Кајмак реф. 1kg"
    assert (row["price"], row["regular_price"], row["is_promo"]) == (769.0, 769.0, False)
    assert row["discount_pct"] is None
    assert row["chain_sku"] == "3782"
    assert row["description"] == "Крем сир, кајмак, Млечни производи"


def test_promotion():
    [row], _ = parse(product("54276", "Lindt &#8211; Чоколадно мече 100g", "25900", "34900", True))
    assert (row["price"], row["regular_price"], row["is_promo"]) == (259.0, 349.0, True)
    assert row["discount_pct"] == 25.79


def test_out_of_stock_is_counted_not_kept():
    rows, unavailable = parse(product("60427", "Stark Bananica – Крем банана 250g", "13500", "13500", False))
    assert (rows, unavailable) == ([], 1)


def test_no_price_is_skipped():
    assert parse(product("1", "X", "0", "0", True), product("2", "Y", "", "", True)) == ([], 0)


def test_discover_counts_pages_from_the_header():
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(200, headers={"X-WP-Total": "5907"}, json=[])

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        targets = adapter.discover(client)
    assert len(calls) == 1
    assert len(targets) == 60
    assert targets[0][0] == "store=online&page=1"
    assert "per_page=100&page=60&" in targets[-1][1]
