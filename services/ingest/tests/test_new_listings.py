"""new_listings.py (2026-10-10): the daily step that finds listings seen for
the first time and links the day's prices once silver exists."""

from datetime import date

import new_listings

DAY = date(2026, 10, 10)


def _price(conn, store, raw, day=DAY, silver=None):
    conn.execute("""insert into price_observations (store_id, raw_string, price, is_promo, in_stock, observed_on, silver_product_id)
                    values (%s, %s, 99, false, true, %s, %s)""", (store, raw, day, silver))


def test_new_listings_are_the_days_listings_without_silver(conn, seed):
    vero, dm = seed.chain("vero"), seed.chain("dm_mk")
    vs, ds = seed.store(vero), seed.store(dm)
    known = seed.silver(vero, "ЛОСОС СВЕЖ")
    _price(conn, vs, "ЛОСОС СВЕЖ", silver=known)
    _price(conn, vs, "НОВ ПРОИЗВОД")
    _price(conn, vs, "ОД ВЧЕРА", day=date(2026, 10, 9))   # another day
    _price(conn, ds, "DM ARTIKAL")                           # chain without silver: set up by hand
    assert new_listings.new_listings(conn, DAY) == [("vero", "НОВ ПРОИЗВОД")]


def test_link_day_links_prices_once_silver_exists(conn, seed):
    vero = seed.chain("vero")
    vs = seed.store(vero)
    _price(conn, vs, "НОВ ПРОИЗВОД")
    sid = seed.silver(vero, "НОВ ПРОИЗВОД")
    assert new_listings.link_day(conn, DAY) == 1
    assert conn.execute("select silver_product_id::text from price_observations").fetchone()[0] == sid
    assert new_listings.new_listings(conn, DAY) == []
