"""gold_price_history (price_history.py): the runs of days at one price behind
"lowest in 3 months", rebuilt from the store prices and continued every night
from gold_chain_prices."""

import datetime as dt

import pytest

import price_history

NEWEST = dt.date(2026, 12, 15)


def _back(n):
    return NEWEST - dt.timedelta(days=n)


@pytest.fixture
def milk(conn, seed):
    """A released product at one chain with two stores and a third one left out."""
    chain = seed.chain("kam")
    gold = seed.gold("Млеко 1л")
    conn.execute("update gold_products set status = 'released' where id = %s", (gold,))
    return {"chain": chain, "gold": gold}


def _rows(conn, gold):
    return [(float(p), a, b) for p, a, b in conn.execute(
        "select price, first_day, last_day from gold_price_history where gold_product_id = %s order by first_day", (gold,))]


def _day(conn, m, back, price, **flags):
    cols = {"second_class": False, **flags}
    conn.execute(
        f"""insert into gold_chain_prices (day, chain_id, gold_product_id, price, {', '.join(cols)})
            values (%s, %s, %s, %s, {', '.join(['%s'] * len(cols))})""",
        (_back(back), m["chain"], m["gold"], price, *cols.values()))


def _filled(conn, m, through_back):
    conn.execute("insert into gold_price_history_fills values (%s, %s, now())", (m["gold"], _back(through_back)))


def _append(conn):
    with conn.cursor() as cur:
        price_history.append(cur)
    # what the commit after it would do
    conn.execute("drop table kept; drop table cut")


def test_append_continues_a_run_and_starts_new_ones(conn, milk):
    _filled(conn, milk, 5)
    conn.execute("insert into gold_price_history values (%s, %s, 80, %s, %s)",
                 (milk["gold"], milk["chain"], _back(30), _back(5)))
    for back, price in ((4, 80), (3, 80), (2, 70), (1, 70), (0, 80)):
        _day(conn, milk, back, price)
    _day(conn, milk, 1, 20, second_class=True)
    _day(conn, milk, 1, 10, short_dated=True)
    _append(conn)
    expected = [(80.0, _back(30), _back(3)), (70.0, _back(2), _back(1)), (80.0, NEWEST, NEWEST)]
    assert _rows(conn, milk["gold"]) == expected
    # again the same night: nothing changes
    _append(conn)
    assert _rows(conn, milk["gold"]) == expected


def test_append_replaces_a_day_whose_prices_changed(conn, milk):
    _filled(conn, milk, 5)
    for back in (4, 3, 2, 1):
        _day(conn, milk, back, 80)
    _append(conn)
    conn.execute("update gold_chain_prices set price = 75 where day = %s", (_back(1),))
    _append(conn)
    assert _rows(conn, milk["gold"]) == [(80.0, _back(4), _back(2)), (75.0, _back(1), _back(1))]


def test_append_leaves_out_unconfirmed_prices_and_unfilled_products(conn, milk):
    _day(conn, milk, 1, 80)
    _append(conn)
    assert _rows(conn, milk["gold"]) == []
    _filled(conn, milk, 5)
    conn.execute("""insert into unconfirmed_prices (day, chain_id, gold_product_id, price, market_price, stores, stores_30d)
                    values (%s, %s, %s, 80, 120, 1, 5)""", (_back(1), milk["chain"], milk["gold"]))
    _append(conn)
    assert _rows(conn, milk["gold"]) == []


def _listing(conn, seed, m, text, prices, **raw):
    """A checked listing of the product: `prices` as (price, store, first back, last back)."""
    silver = seed.silver(m["chain"], text, check_status="checked")
    conn.execute("""insert into silver_products_gold_product (gold_product_id, silver_product_id, confidence, source)
                    values (%s, %s, 0.9, 'auto')""", (m["gold"], silver))
    raw_id = seed._insert("raw_products", chain_id=m["chain"], raw_string=text, silver_product_id=silver,
                          first_seen=_back(60), last_seen=NEWEST, **raw)
    ids = {p: seed._insert("prices", chain_id=m["chain"], raw_product_id=raw_id, price=p) for p in {p[0] for p in prices}}
    for price, store, first, last in prices:
        no = conn.execute("select store_no from stores where id = %s", (store,)).fetchone()[0]
        conn.execute("insert into price_stores (price_id, store_no, first_seen, last_seen) values (%s, %s, %s, %s)",
                     (ids[price], no, _back(first), _back(last)))
    return silver


def test_rebuild_takes_the_stores_median_day_by_day(conn, seed, milk):
    a, b, c, off = (seed.store(milk["chain"]) for _ in range(4))
    conn.execute("update stores set excluded_from_comparison = true where id = %s", (off,))
    _listing(conn, seed, milk, "МЛЕКО 1Л", [
        (80, a, 40, 11), (70, a, 10, 0), (80, b, 40, 0), (80, c, 40, 6), (70, c, 5, 0), (10, off, 40, 0)])
    _listing(conn, seed, milk, "МЛЕКО 1Л КРАТОК РОК", [(5, a, 40, 0)], short_dated=True)
    with conn.cursor() as cur:
        price_history.rebuild(cur, [milk["gold"]], NEWEST)
    # the newest day is append()'s, from the day's own prices
    assert _rows(conn, milk["gold"]) == [(80.0, _back(40), _back(6)), (70.0, _back(5), _back(1))]


def test_due_after_a_listing_joins_or_leaves(conn, seed, milk):
    other = seed.gold("Друго млеко")
    conn.execute("update gold_products set status = 'released' where id = %s", (other,))
    held = seed.gold("Чека слика")
    conn.execute("update gold_products set status = 'pending' where id = %s", (held,))

    def due():
        with conn.cursor() as cur:
            return set(price_history.due(cur))

    assert due() == {milk["gold"], other}
    silver = _listing(conn, seed, milk, "МЛЕКО 1Л", [])
    conn.execute("insert into gold_price_history_fills select id, %s, now() + interval '1 hour' from gold_products", (NEWEST,))
    assert due() == set()
    # moved from milk to the other one, as the trigger stamps it: both are rebuilt
    conn.execute("""update silver_products_gold_product set gold_product_id = %s, previous_gold_product_id = %s,
                    moved_at = now() + interval '2 hours' where silver_product_id = %s""", (other, milk["gold"], silver))
    assert due() == {milk["gold"], other}
