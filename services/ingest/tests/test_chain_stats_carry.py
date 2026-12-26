"""A chain whose list for the day isn't parsed yet keeps its latest earlier
prices on the site (chain_stats.CARRY_FROM_SQL / carry_forward): Tinex's
~12 h download and chains still downloading at the 17:00 fallback showed
with no prices at all until the night run."""

import datetime as dt
import uuid

from chain_stats import CARRY_DAYS, CARRY_FROM_SQL, carry_forward

DAY = dt.date(2026, 12, 15)


def _price(conn, chain_id, day, gold_id, price):
    conn.execute(
        """insert into gold_chain_prices (day, chain_id, gold_product_id, second_class, price, stores)
           values (%s, %s, %s, false, %s, 3)""", (day, chain_id, gold_id, price))


def _parsed(conn, seed, chain_id, *days):
    """The chain's list was really parsed on these days."""
    store_no = conn.execute("select store_no from stores where id = %s", (seed.store(chain_id),)).fetchone()[0]
    for day in days:
        conn.execute("insert into store_days (store_no, day) values (%s, %s)", (store_no, day))


def test_only_chains_missing_today_carry_their_latest_day(conn, seed):
    parsed, late, stale, off = (seed.chain(s) for s in ("parsed", "late", "stale", "off"))
    conn.execute("update chains set enabled = false where id = %s", (off,))
    gold = str(uuid.uuid4())
    _price(conn, parsed, DAY, gold, 100)
    _price(conn, parsed, DAY - dt.timedelta(days=1), gold, 90)
    _price(conn, late, DAY - dt.timedelta(days=2), gold, 80)
    _price(conn, late, DAY - dt.timedelta(days=1), gold, 85)
    _price(conn, stale, DAY - dt.timedelta(days=CARRY_DAYS + 1), gold, 70)
    _price(conn, off, DAY - dt.timedelta(days=1), gold, 60)

    for chain in (parsed, late, stale, off):
        _parsed(conn, seed, chain, *(DAY - dt.timedelta(days=n) for n in range(1, CARRY_DAYS + 2)))

    carried = dict(conn.execute(CARRY_FROM_SQL, {"day": DAY, "carry": CARRY_DAYS}).fetchall())
    assert {str(k): v for k, v in carried.items()} == {late: DAY - dt.timedelta(days=1)}

    with conn.cursor() as cur:
        carry_forward(cur, DAY, carried, "gold_chain_prices", "gold_product_id, second_class, price, stores")
    today = {str(c): float(p) for c, p in conn.execute(
        "select chain_id, price from gold_chain_prices where day = %s", (DAY,))}
    assert today == {parsed: 100.0, late: 85.0}


def test_a_carried_day_is_not_carried_again(conn, seed):
    """Amaro's list stopped on 2026-12-21: the 22nd's copy fed the 23rd's and so on."""
    chain, gold = seed.chain("down"), str(uuid.uuid4())
    last = DAY - dt.timedelta(days=CARRY_DAYS)
    _parsed(conn, seed, chain, last)
    for n in range(CARRY_DAYS + 1):  # the real day and its copies, today's included
        _price(conn, chain, last + dt.timedelta(days=n), gold, 70)

    def carried(day):
        return dict(conn.execute(CARRY_FROM_SQL, {"day": day, "carry": CARRY_DAYS}).fetchall())

    conn.execute("delete from gold_chain_prices where day = %s", (DAY,))
    assert {str(k): v for k, v in carried(DAY).items()} == {chain: last}  # from the list, not a copy
    assert carried(DAY + dt.timedelta(days=1)) == {}


def test_carried_unconfirmed_rows_follow_the_carried_chain_only(conn, seed):
    late, parsed = seed.chain("late"), seed.chain("parsed")
    gold = str(uuid.uuid4())
    for chain in (late, parsed):
        conn.execute("""insert into unconfirmed_prices (day, chain_id, gold_product_id, price, market_price,
                            stores, stores_30d) values (%s, %s, %s, 50, 100, 1, 5)""",
                     (DAY - dt.timedelta(days=1), chain, gold))
    with conn.cursor() as cur:
        carry_forward(cur, DAY, {late: DAY - dt.timedelta(days=1)}, "unconfirmed_prices",
                      "gold_product_id, price, market_price, stores, stores_30d")
    chains = [str(r[0]) for r in conn.execute("select chain_id from unconfirmed_prices where day = %s", (DAY,))]
    # a parsed chain with no unconfirmed rows today must not get yesterday's back
    assert chains == [late]
