"""Short-dated stock ("КРАТОК РОК", Zegin's "ROK 03.2027", Tinex's trailing
"РОК") is its own price row, so it never sets a chain's price (migrations 0117
and 0120, chain_stats.py)."""

import datetime as dt

import pytest

from chain_stats import GOLD_CHAIN_PRICES_SQL, UNCONFIRMED_SQL

DAY = dt.date(2026, 12, 23)

LISTINGS = [
    ("zegin", "ROK 03.2027 NIVEA krema 50ml", True, dt.date(2027, 3, 1)),
    ("zegin", "ROK 3/2027 NIVEA krema 50ml", True, dt.date(2027, 3, 1)),
    ("zegin", "ROK AIRWAVES AIR drg. (ALMAROK)", True, None),
    ("zegin", "ROK 13.2027 NIVEA krema 50ml", True, None),
    ("zegin", "ROCKS lizalki", False, None),
    ("zegin", "AIRWAVES AIR drg. (ALMAROK)", False, None),
    ("vero", "ЈОГУРТ 1200Г 3% АЛПСКО (КРАТОК РОК)", True, None),
    ("vero", "(КРАТОК РОК)КОЛАЧИ САНДЕЈ БИСКОТИ 350 ГР", True, None),
    ("vero", "БИСКВИТИ БАМБИ ПЛАЗМА 150Г(краток рок)", True, None),
    ("tinex", "МИЛКА АЛПИНЕ ЧОКОЛАДО 250ГР РОК", True, None),
    ("tinex", "КОУКАКИС КЕФИР 330МЛ РОК", True, None),
    ("tinex", "СОК ЈАБОЛКО И КИВИ 0.5Л РОК", False, None),
    ("tinex", "КАРДУ АМБЕР РОК ВИСКИ 0.7Л", False, None),
    ("tinex", "НИСКА ЧАША РОК БАР", False, None),
    ("montenegro", "СОК ПРАСКА И МАНДАРИНА 0.5Л РОК", False, None),
    # "Рок" the juice and biscuit brand, and words that only look like it
    ("vero", "ПИЈАЛАК РОК МУЛТИВИТАМИН 500МЛ", False, None),
    ("vero", "ОБРОК АКТИВИА СО ЈАГОДА 163ГР", False, None),
    ("zito", "СОК РОК 500мл", False, None),
    ("montenegro", "КРАТОК РОКЕР", False, None),
    ("spar", "ROK NA TRAEWE", False, None),
    ("ramstore", "ROK SOK 0.5L", False, None),
]


@pytest.mark.parametrize("slug, raw, short, month", LISTINGS)
def test_listing_text(conn, slug, raw, short, month):
    assert conn.execute("select is_short_dated_listing(%s, %s), short_dated_month(%s, %s)",
                        (slug, raw, slug, raw)).fetchone() == (short, month)


def _with_trigger(conn):
    # LIKE copies no triggers; the function is public's, reading the scratch chains
    conn.execute("""create trigger raw_products_second_class before insert or update of raw_string, chain_id
                    on raw_products for each row execute function set_raw_product_second_class()""")


def _sold(conn, seed, chain, gold, raw, price, stores):
    silver = seed.silver(chain, raw, check_status="checked")
    seed._insert("silver_products_gold_product", gold_product_id=gold, silver_product_id=silver,
                 confidence=0.9, source="auto")
    listing = seed._insert("raw_products", chain_id=chain, raw_string=raw, silver_product_id=silver,
                           first_seen=DAY, last_seen=DAY)
    price_id = seed._insert("prices", raw_product_id=listing, chain_id=chain, price=price, is_promo=False, in_stock=True)
    for store in stores:
        conn.execute("""insert into price_stores (price_id, store_no, first_seen, last_seen)
                        select %s, store_no, %s, %s from stores where id = %s""", (price_id, DAY, DAY, store))


def test_short_dated_stock_is_its_own_price_row(conn, seed):
    _with_trigger(conn)
    zegin = seed.chain("zegin")
    stores = [seed.store(zegin) for _ in range(3)]
    gold = seed.gold("НИВЕА Крема 50мл", status="released")
    _sold(conn, seed, zegin, gold, "NIVEA krema 50ml", 200, stores)
    _sold(conn, seed, zegin, gold, "ROK 03.2027 NIVEA krema 50ml", 80, stores)
    over = seed.gold("НИВЕА Крема 100мл", status="released")
    _sold(conn, seed, zegin, over, "ROK 11.2026 NIVEA krema 100ml", 90, stores[:1])
    mixed = seed.gold("НИВЕА Крема 150мл", status="released")
    _sold(conn, seed, zegin, mixed, "ROK 03.2027 NIVEA krema 150ml", 90, stores[:1])
    _sold(conn, seed, zegin, mixed, "ROK 05.2027 NIVEA krema 150ml", 110, stores[1:2])

    conn.execute(GOLD_CHAIN_PRICES_SQL, {"day": DAY})
    rows = conn.execute("""select gold_product_id::text, short_dated, best_before, price, stores
                           from gold_chain_prices order by short_dated, price""").fetchall()
    assert [r for r in rows if r[0] == gold] == [
        (gold, False, None, 200.0, 3), (gold, True, dt.date(2027, 3, 1), 80.0, 3)]
    # a month that is over isn't shown; listings that disagree share one row without it
    assert [r for r in rows if r[0] == over] == [(over, True, None, 90.0, 1)]
    assert [r for r in rows if r[0] == mixed] == [(mixed, True, None, 100.0, 2)]


def test_short_dated_stock_is_not_an_unconfirmed_price(conn, seed):
    """a cheap short-dated listing at one store used to look like a chain's own suspicious price"""
    _with_trigger(conn)
    gold = seed.gold("НИВЕА Крема 50мл", status="released")
    for slug in ("vero", "kam", "zegin"):
        chain = seed.chain(slug)
        stores = [seed.store(chain) for _ in range(3)]
        if slug == "zegin":
            _sold(conn, seed, chain, gold, "ROK NIVEA krema 50ml", 50, stores[:1])
        else:
            _sold(conn, seed, chain, gold, "НИВЕА КРЕМА 50МЛ", 200, stores)
    rows = conn.execute(UNCONFIRMED_SQL.replace("and stores < %(share)s * stores30", ""),
                        {"day": DAY, "lookback": 30, "ratio": 0.75}).fetchall()
    assert rows == []
