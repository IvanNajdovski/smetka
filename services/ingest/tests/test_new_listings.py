"""new_listings.py (2026-10-10): the daily step that finds listings seen for
the first time and links the day's prices once silver exists."""

from datetime import date

import new_listings
from price_store import write_chain_day

DAY = date(2026, 10, 10)


def _price(conn, store, raw, day=DAY):
    chain = conn.execute("select chain_id from stores where id = %s", (store,)).fetchone()[0]
    write_chain_day(conn, str(chain), day, [{"store_id": store, "raw_string": raw, "price": 99, "unit_price": None,
                    "regular_price": None, "discount_pct": None, "is_promo": False, "promo_start": None,
                    "promo_end": None, "in_stock": True, "description": None, "barcode": None, "chain_sku": None}], {store})


def test_new_listings_are_the_days_listings_without_silver(conn, seed):
    vero, dm = seed.chain("vero"), seed.chain("dm_mk")
    vs, ds = seed.store(vero), seed.store(dm)
    seed.silver(vero, "ЛОСОС СВЕЖ")
    _price(conn, vs, "ЛОСОС СВЕЖ")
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
    assert conn.execute("select silver_product_id::text from raw_products").fetchone()[0] == sid
    assert new_listings.new_listings(conn, DAY) == []


def test_silver_targets_since_a_day_and_min_days(conn, seed, monkeypatch):
    # the query new_listings.run hands to build_silver_products (broke once, unseen)
    import build_silver_products
    # both days are flyer revisions (tests/test_silver_revision_days.py)
    monkeypatch.setattr(build_silver_products, "revision_days", lambda chains: {date(2026, 10, 9), DAY})
    dm = seed.chain("dm_mk")
    ds = seed.store(dm)
    seed.silver(dm, "СТАРО")
    _price(conn, ds, "ДВА ДЕНА", day=date(2026, 10, 9))
    write_chain_day(conn, str(dm), DAY, [{"store_id": ds, "raw_string": raw, "price": 99, "is_promo": False, "in_stock": True}
                                         for raw in ("ДВА ДЕНА", "ЕДЕН ДЕН")], {ds})
    rows = build_silver_products.target_rows(conn, ["dm_mk"], None, None, None, since=DAY)
    assert sorted(r[3] for r in rows) == ["ДВА ДЕНА", "ЕДЕН ДЕН"]
    rows = build_silver_products.target_rows(conn, ["dm_mk"], None, None, None, since=DAY, min_days=2)
    assert [r[3] for r in rows] == ["ДВА ДЕНА"]
    # the same flyer again on 10-09: one reading, not two
    monkeypatch.setattr(build_silver_products, "revision_days", lambda chains: {DAY})
    assert build_silver_products.target_rows(conn, ["dm_mk"], None, None, None, since=DAY, min_days=2) == []


def test_listings_only_at_excluded_stores_get_no_silver(conn, seed):
    # Vero's Џамбо stores (toys, decor) are excluded from comparison: their
    # own listings wait until a regular store lists them (2026-11-03)
    vero = seed.chain("vero")
    seed.silver(vero, "ЛОСОС СВЕЖ")
    jambo, regular = seed.store(vero), seed.store(vero)
    conn.execute("update stores set excluded_from_comparison = true where id = %s", (jambo,))
    _price(conn, jambo, "КОЛИЧКА ИГРАЧКА")
    assert new_listings.new_listings(conn, DAY) == []
    _price(conn, regular, "КОЛИЧКА ИГРАЧКА")  # a regular store lists it too
    assert new_listings.new_listings(conn, DAY) == [("vero", "КОЛИЧКА ИГРАЧКА")]
