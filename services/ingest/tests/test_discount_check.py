"""discount_check.py: promotions against the price the store charged before
them. Prices are real ones from December 2026."""

import datetime as dt

import pytest

from discount_check import Span, Usual, apply, corrected, find, judge_listing, judge_store, merge_listings

DAY = dt.date(2026, 12, 29)


def ago(n):
    return DAY - dt.timedelta(days=n)


def plain(price, first, last):
    return Span(price, None, False, ago(first), ago(last))


def promo(price, regular, first, last=0):
    return Span(price, regular, True, ago(first), ago(last))


# Ramstore's sardines: 57, a few days at 67, then "59, was 67"
SARDINES = [plain(57, 80, 27), plain(67, 26, 15), promo(59, 67, 14)]


@pytest.mark.parametrize("spans, expected", [
    pytest.param(SARDINES, (True, Usual(57, ago(27))), id="raised just before"),
    pytest.param([plain(295, 60, 19), plain(399, 18, 13), promo(259, 399, 12)], (True, Usual(295, ago(19))), id="smaller than said"),
    pytest.param([plain(100, 60, 10), promo(80, 100, 9)], (True, None), id="an honest promotion"),
    pytest.param([plain(120, 100, 70), plain(100, 69, 10), promo(90, 120, 9)], (True, None), id="did charge the old price"),
    pytest.param([plain(57, 20, 10), promo(59, 67, 9)], (False, None), id="too few days known"),
    pytest.param([plain(57, 140, 100), promo(59, 67, 99)], (False, None), id="promotion too old to judge"),
    pytest.param([promo(59, 67, 60, 40), plain(59, 39, 10), promo(59, 67, 9)], (False, None), id="a promotion listed without its mark"),
    # earlier discounts never count as the usual price
    pytest.param([plain(57, 80, 50), promo(49, 57, 49, 40), plain(57, 39, 27), plain(67, 26, 15), promo(59, 67, 14)],
                 (True, Usual(57, ago(27))), id="an earlier discount before the raise"),
    pytest.param([plain(100, 80, 50), promo(70, 100, 49, 30), plain(100, 29, 10), promo(80, 100, 9)], (True, None),
                 id="an earlier, deeper discount doesn't make this one unreal"),
    pytest.param([plain(57, 80, 0)], (False, None), id="not on promotion"),
])
def test_one_store(spans, expected):
    assert judge_store(spans, DAY) == expected


def test_half_the_stores_must_be_judged_and_agree():
    honest = [plain(67, 80, 15), promo(59, 67, 14)]
    unknown = [promo(59, 67, 14)]
    assert judge_listing({"a": SARDINES, "b": SARDINES, "c": honest}, DAY) == Usual(57, ago(27))
    assert judge_listing({"a": SARDINES, "b": honest}, DAY) is None
    assert judge_listing({"a": SARDINES, "b": unknown}, DAY) == Usual(57, ago(27))
    assert judge_listing({"a": SARDINES, "b": unknown, "c": unknown}, DAY) is None


def test_every_listing_of_a_product_must_agree():
    assert merge_listings([Usual(57, DAY), None]) is None
    assert merge_listings([Usual(57, ago(3)), Usual(60, DAY)]) == Usual(60, DAY)


@pytest.mark.parametrize("price, claimed, usual, expected", [
    (59, 67, 57, (True, None)),
    (57, 67, 57, (True, None)),
    (259, 399, 295, (True, 295)),
    (95, 102, 100, (False, 100)),  # 7% said, 5% real: too close to call out
])
def test_corrected(price, claimed, usual, expected):
    assert corrected(price, claimed, usual) == expected


def _listing(conn, seed, chain, gold, stores, spans, short_dated=False):
    raw = seed._insert("raw_products", chain_id=chain, raw_string=f"x {gold} {short_dated}",
                       first_seen=ago(120), last_seen=DAY)
    silver = seed.silver(chain, f"x {gold} {short_dated}", check_status="checked")
    conn.execute("update raw_products set silver_product_id = %s, short_dated = %s where id = %s", (silver, short_dated, raw))
    conn.execute("""insert into silver_products_gold_product (gold_product_id, silver_product_id, confidence, source)
                    values (%s, %s, 1, 'auto')""", (gold, silver))
    for s in spans:
        price_id = conn.execute(
            """insert into prices (raw_product_id, chain_id, price, regular_price, is_promo)
               values (%s, %s, %s, %s, %s) returning id""",
            (raw, chain, s.price, s.regular, s.promo)).fetchone()[0]
        for no in stores:
            conn.execute("insert into price_stores (price_id, store_no, first_seen, last_seen) values (%s, %s, %s, %s)",
                         (price_id, no, s.first, s.last))


def _day_row(conn, chain, gold, price, regular):
    conn.execute("""insert into gold_chain_prices (day, chain_id, gold_product_id, second_class, price, regular, stores)
                    values (%s, %s, %s, false, %s, %s, 1)""", (DAY, chain, gold, price, regular))


def test_the_day_is_corrected(conn, seed):
    chain, dm = seed.chain("ramstore"), seed.chain("dm")
    store = {c: conn.execute("select store_no from stores where id = %s", (seed.store(c),)).fetchone()[0] for c in (chain, dm)}
    names = ("sardines", "shrimps", "honest", "short-dated", "dm")
    gold = {n: seed.gold(n) for n in names}
    conn.execute("update gold_products set status = 'released' where id = any(%s::uuid[])", (list(gold.values()),))
    shrimps = [plain(295, 60, 19), plain(399, 18, 13), promo(259, 399, 12)]
    _listing(conn, seed, chain, gold["sardines"], [store[chain]], SARDINES)
    _listing(conn, seed, chain, gold["shrimps"], [store[chain]], shrimps)
    _listing(conn, seed, chain, gold["honest"], [store[chain]], [plain(100, 60, 10), promo(80, 100, 9)])
    _listing(conn, seed, chain, gold["short-dated"], [store[chain]], SARDINES, short_dated=True)
    _listing(conn, seed, dm, gold["dm"], [store[dm]], SARDINES)
    rows = {"sardines": (59, 67), "shrimps": (259, 399), "honest": (80, 100), "short-dated": (59, 67), "dm": (59, 67)}
    for n, (price, regular) in rows.items():
        _day_row(conn, dm if n == "dm" else chain, gold[n], price, regular)

    with conn.cursor() as cur:
        found = find(cur, DAY)
        assert {k[1] for k in found} == {gold["sardines"], gold["shrimps"]}
        assert apply(cur, DAY, found) == 2
        assert apply(cur, DAY, found) == 0  # already done
    got = {n: conn.execute("select regular, claimed_regular, usual, usual_until from gold_chain_prices where gold_product_id = %s",
                           (g,)).fetchone() for n, g in gold.items()}
    assert got["sardines"] == (None, 67, 57, ago(27))
    assert got["shrimps"] == (295, 399, 295, ago(19))
    assert all(got[n] == (rows[n][1], None, None, None) for n in ("honest", "short-dated", "dm"))
