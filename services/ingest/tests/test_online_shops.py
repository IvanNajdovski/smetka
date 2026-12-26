"""The chains' web shops (online_shops.py): markup and feeds as served on 2026-12-26."""

from datetime import date

import pytest

import online_shops as o


@pytest.mark.parametrize("text,value", [("1.149,00 ден.", 1149), ("977,00 ден.", 977), ("299 ден", 299), ("1.299 ден", 1299), (" 33,30&nbsp;", 33.3)])
def test_money(text, value):
    assert o.money(text) == value


def test_zegin_card_with_and_without_a_sale():
    def card(prices, form='<form class="commerce-order-item-add-to-cart-form"> <input class="button--add-to-cart button">'):
        return (f'<div class="product__content"> <h2 class="product__title"> <a href="/index.php/mk/fleurance-krem-50-ml">'
                f' <div class="field">FLEURANCE Крем &amp; серум, 50 мл</div> </a> </h2> {prices} {form}')
    sale = '<div class="price price--listed"> <div>1.149,00 ден.</div></div> <div class="price price--original"> <div>977,00 ден.</div></div>'
    [p] = o.zegin_products(card(sale))
    assert p == {"id": "fleurance-krem-50-ml", "name": "FLEURANCE Крем & серум, 50 мл", "price": 977, "regular": 1149,
                 "url": "https://zegin.com.mk/mk/fleurance-krem-50-ml", "in_stock": True}
    sold_out = '<form class="commerce-order-item-add-to-cart-form"> <input disabled="disabled" name="outofstock" value="Нема на залиха" />'
    [p] = o.zegin_products(card('<div class="price price--original"> <div>180,00 ден.</div></div>', form=sold_out))
    assert (p["price"], p["regular"], p["in_stock"]) == (180, None, False)


def test_ramstore_card():
    page = ('x <div class="product-item" data-productid="40728"> <h2 class="product-title"> <a href="/avokado-1kg">'
            '&#x410;&#x412;&#x41E;&#x41A;&#x410;&#x414;&#x41E; 1&#x41A;&#x413;</a> </h2> <h2 class="product-unit-price"> 100 ГР: =29.9ДЕН </h2>'
            '<span class="price actual-price">299 &#x434;&#x435;&#x43D;</span> <input id="itemquantity40728_1">')
    [p] = o.ramstore_products(page)
    assert (p["id"], p["name"], p["price"], p["in_stock"], p["url"]) == ("40728", "АВОКАДО 1КГ", 299, True, "https://ramstoredodoma.com.mk/avokado-1kg")


def test_feeds():
    [a] = o.amaro_products([{"id": 7, "name": "Вино", "permalink": "https://amaro.mk/v", "is_in_stock": True,
                             "prices": {"price": "600", "regular_price": "750", "currency_minor_unit": 0}}])
    assert (a["id"], a["price"], a["regular"]) == ("7", 600, 750)
    [v] = o.viola_products([{"id": "0000005", "name": "BIOKAP  ampuli (x1)", "price": 115, "originalPrice": 115, "quantity": 0.0}])
    assert (v["name"], v["regular"], v["in_stock"]) == ("BIOKAP ampuli (x1)", None, False)

    sale, plain = o.eurofarm_products([{"id": 1, "naslov_mk": "Always", "cena": 299, "acena": 259, "kolicina": 4},
                                       {"id": 2016, "naslov_mk": "ACC", "cena": 223, "acena": 223, "kolicina": 0}])
    assert (sale["price"], sale["regular"], sale["in_stock"]) == (259, 299, True)
    assert (plain["price"], plain["regular"], plain["in_stock"]) == (223, None, False)
    assert plain["url"] == "https://e-eurofarmapteka.mk/product.php?product=2016"


def test_ramstore_form_fields():
    assert dict(o._form({"a": None, "b": True, "c": {"d": [1, 2]}})) == {"a": "", "b": "true", "c[d][0]": "1", "c[d][1]": "2"}


def test_rows_leave_out_unknown_out_of_stock_and_odd_prices():
    def p(id_, price=100, regular=None, stock=True):
        return o.product(id_, f"P{id_}", "https://x", price, regular, stock)
    known = {str(i): f"raw{i}" for i in range(1, 8)}
    rows, odd = o.rows_of([p(1), p(2, stock=False), p(3, 1000), p(4, 40), p(5, 45, 90), p(6), p(7, 201, 420), p(9)],
                          known, {"raw1": 110, "raw3": 100, "raw4": 100, "raw5": 100, "raw7": 201})
    assert [r["raw_string"] for r in rows] == ["raw1", "raw5", "raw6", "raw7"]  # a half-price sale is no mismatch
    assert len(odd) == 2


@pytest.mark.parametrize("chain", ["amaro", "zegin"])
def test_reviewed_matches_are_one_to_one(chain):
    known = o.reviewed_matches(chain)
    assert len(known) > 700 and len(set(known.values())) == len(known)


def test_write_replaces_and_keeps_the_old_rows_when_a_run_is_too_small(conn, seed):
    chain = seed.chain("viola")
    conn.execute("insert into online_shops (chain_id, url) values (%s, 'https://x')", (chain,))
    conn.commit()

    def row(i):
        return {"shop_product_id": str(i), "raw_string": f"r{i}", "name": "n", "url": "https://x", "price": 10, "regular": None}
    held = lambda: sorted(r[0] for r in conn.execute("select shop_product_id from online_prices").fetchall())  # noqa: E731
    assert o.write(conn, "viola", [row(i) for i in range(4)], date(2026, 12, 26)) == 4
    with pytest.raises(RuntimeError, match="kept the old"):
        o.write(conn, "viola", [row(9)], date(2026, 12, 27))
    assert held() == ["0", "1", "2", "3"]
    o.write(conn, "viola", [row(2), row(3), row(5)], date(2026, 12, 27))
    assert held() == ["2", "3", "5"]


def test_name_matches_need_one_listing(conn, seed):
    chain = seed.chain("viola")
    for raw in ("BIOKAP ampuli", "Same", "SAME"):
        seed.silver(chain, raw)
    found = o.name_matches(conn, "viola", [o.product(1, "Biokap  ampuli", "u", 1, None, True), o.product(2, "same", "u", 1, None, True)])
    assert found == {"1": "BIOKAP ampuli"}
