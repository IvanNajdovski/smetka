"""parse.py links each listing to its silver row by (chain, raw_string) as it
writes (added 2026-10-08: only days present when silver was built got linked,
leaving 1.67M later rows unlinked). Since the price-storage switch the link
lives once on raw_products."""

from datetime import date

from price_store import write_chain_day


def _row(store_id, raw, price):
    return {"store_id": store_id, "raw_string": raw, "price": price, "unit_price": None, "regular_price": None,
            "discount_pct": None, "is_promo": False, "promo_start": None, "promo_end": None, "in_stock": True,
            "description": None, "barcode": None, "chain_sku": None}


def _link(conn, chain, raw):
    return conn.execute("select silver_product_id::text from raw_products where chain_id = %s and raw_string = %s",
                        (chain, raw)).fetchone()[0]


def test_new_day_links_to_own_chains_silver(conn, seed):
    vero, kam = seed.chain("vero"), seed.chain("kam")
    vero_store = seed.store(vero)
    vero_silver = seed.silver(vero, "ЛОСОС СВЕЖ")
    seed.silver(kam, "ЛОСОС СВЕЖ")
    write_chain_day(conn, vero, date(2026, 10, 8), [_row(vero_store, "ЛОСОС СВЕЖ", 1499), _row(vero_store, "НОВ ПРОИЗВОД", 99)], {vero_store})
    assert _link(conn, vero, "ЛОСОС СВЕЖ") == vero_silver
    assert _link(conn, vero, "НОВ ПРОИЗВОД") is None  # no silver yet: stays unlinked


def test_reparse_keeps_an_existing_link(conn, seed):
    vero = seed.chain("vero")
    store = seed.store(vero)
    silver = seed.silver(vero, "СОК")
    day = date(2026, 10, 8)
    write_chain_day(conn, vero, day, [_row(store, "СОК", 50)], {store})
    conn.execute("update raw_products set silver_product_id = %s", (silver,))
    conn.execute("delete from silver_products where id = %s", (silver,))
    write_chain_day(conn, vero, day, [_row(store, "СОК", 55)], {store})
    assert _link(conn, vero, "СОК") == silver


def test_latest_day_sets_description_and_codes(conn, seed):
    mt = seed.chain("montenegro")
    store = seed.store(mt)
    write_chain_day(conn, mt, date(2026, 10, 9), [{**_row(store, "СОК", 50), "barcode": "531", "description": "нова"}], {store})
    write_chain_day(conn, mt, date(2026, 10, 1), [{**_row(store, "СОК", 50), "barcode": "999", "description": "стара"}], {store})
    assert conn.execute("select barcode, description, first_seen, last_seen from raw_products").fetchone() == (
        "531", "нова", date(2026, 10, 1), date(2026, 10, 9))
