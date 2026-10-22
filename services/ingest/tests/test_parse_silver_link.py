"""parse.py links each observation to its silver row by (chain, raw_string)
as it loads (added 2026-10-08: only days present when silver was built got
linked, leaving 1.67M later rows unlinked)."""

from datetime import date

from parse import _CREATE_STAGING_SQL, upsert_batch


def _row(store_id, raw, price, day):
    return (store_id, raw, price, None, None, False, None, None, None, None, True, None, None, day)


def _link(conn, store_id, raw, day):
    return conn.execute(
        "select silver_product_id::text from price_observations where store_id = %s and raw_string = %s and observed_on = %s",
        (store_id, raw, day),
    ).fetchone()[0]


def test_new_day_links_to_own_chains_silver(conn, seed):
    vero, kam = seed.chain("vero"), seed.chain("kam")
    vero_store = seed.store(vero)
    vero_silver = seed.silver(vero, "ЛОСОС СВЕЖ")
    seed.silver(kam, "ЛОСОС СВЕЖ")
    conn.execute(_CREATE_STAGING_SQL)
    day = date(2026, 10, 8)
    upsert_batch(conn, [_row(vero_store, "ЛОСОС СВЕЖ", 1499, day), _row(vero_store, "НОВ ПРОИЗВОД", 99, day)], day)
    assert _link(conn, vero_store, "ЛОСОС СВЕЖ", day) == vero_silver
    assert _link(conn, vero_store, "НОВ ПРОИЗВОД", day) is None  # no silver yet: stays unlinked


def test_reparse_keeps_an_existing_link(conn, seed):
    vero = seed.chain("vero")
    store = seed.store(vero)
    silver = seed.silver(vero, "СОК")
    conn.execute(_CREATE_STAGING_SQL)
    day = date(2026, 10, 8)
    upsert_batch(conn, [_row(store, "СОК", 50, day)], day)
    conn.execute("delete from silver_products where id = %s", (silver,))
    upsert_batch(conn, [_row(store, "СОК", 55, day)], day)
    assert _link(conn, store, "СОК", day) == silver
