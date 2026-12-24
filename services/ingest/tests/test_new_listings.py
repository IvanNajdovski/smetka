"""new_listings.py (2026-10-10): the daily step that finds listings seen for
the first time and links the day's prices once silver exists."""

from datetime import date, timedelta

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
    _price(conn, vs, "ПОМИНАТО", day=new_listings.seen_since(DAY) - timedelta(days=1))   # gone since
    _price(conn, ds, "DM ARTIKAL")                           # chain without silver: set up by hand
    assert new_listings.new_listings(conn, DAY) == [("vero", "НОВ ПРОИЗВОД")]


def test_a_list_that_lands_after_the_nights_run_is_picked_up_the_next_night(conn, seed):
    """Tinex, 2026-12-02: its list landed at 03:47, after the 00:30 run for
    that day, and the next runs only read listings seen on their own day"""
    import build_silver_products
    tinex = seed.chain("tinex")
    seed.silver(tinex, "СТАРО")
    _price(conn, seed.store(tinex), "ОРБИТ ГУМИ ЗА ЏВАКАЊЕ 16/1", day=DAY)
    night = DAY + timedelta(days=1)  # Tinex's own list for this day isn't in yet
    assert new_listings.new_listings(conn, night) == [("tinex", "ОРБИТ ГУМИ ЗА ЏВАКАЊЕ 16/1")]
    rows = build_silver_products.target_rows(conn, ["tinex"], since=new_listings.seen_since(night),
                                             first_seen_since=new_listings.window_start(night))
    assert [r[3] for r in rows] == ["ОРБИТ ГУМИ ЗА ЏВАКАЊЕ 16/1"]
    seed.silver(tinex, "ОРБИТ ГУМИ ЗА ЏВАКАЊЕ 16/1")
    assert new_listings.link_day(conn, night) == 1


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


def test_daily_quota_stops_silver_for_the_other_chains(monkeypatch, capsys):
    """2026-11-06: each chain's build backed off on every chunk of an exhausted
    daily quota and held the price import for hours; now the first one stops all"""
    import contextlib
    from llm_match import DailyQuotaExhausted
    built = []

    def fake_run(chains, *a, **k):
        built.append(chains)
        raise DailyQuotaExhausted("429 daily quota exhausted")
    monkeypatch.setattr(new_listings, "new_listings", lambda conn, day, until=None:
                        [("dm_mk", "D"), ("ramstore", "A"), ("spar", "B"), ("vero", "C")])
    monkeypatch.setattr(new_listings.build_silver_products, "run", fake_run)
    monkeypatch.setattr(new_listings.db, "connect", lambda *a, **k: contextlib.nullcontext())
    monkeypatch.setattr(new_listings, "link_day", lambda conn, day, until=None: 0)
    monkeypatch.setattr(new_listings.dm_snap, "run", lambda since, apply: [])
    monkeypatch.setattr(new_listings, "report", lambda *a, **k: "report.md")
    monkeypatch.setattr(new_listings.subprocess, "run", lambda *a, **k: None)
    monkeypatch.setattr(new_listings.run_log, "silver_created", lambda rid: 0)
    logged = {}
    monkeypatch.setattr(new_listings.run_log, "silver_start", lambda day, until, found: logged.update(found=found) or "run-1")
    monkeypatch.setattr(new_listings.run_log, "silver_finish", lambda rid, status, **k: logged.update(rid=rid, status=status, **k))
    new_listings.run(DAY)
    assert built == [["ramstore", "spar", "vero"]]  # one pass, dm's own pass never starts
    assert "left for later: ramstore, spar, vero, dm_mk" in capsys.readouterr().out
    # the admin Runs page shows the quota stop and what it left
    assert logged["found"] == 4
    assert (logged["rid"], logged["status"]) == ("run-1", "quota")
    assert logged["chains_left"] == ["ramstore", "spar", "vero", "dm_mk"]



def test_window_keeps_old_backlog_out_and_newest_go_first(conn, seed):
    """2026-11-06: 3,388 of Vero's 3,480 listings without silver were first
    seen 09-28..11-02; in the daily step they spent the morning's quota
    before the day's new products"""
    import build_silver_products
    vero = seed.chain("vero")
    seed.silver(vero, "СТАРО")
    vs = seed.store(vero)
    old_day = new_listings.window_start(DAY) - timedelta(days=1)
    for raw, first in (("ЗАОСТАНАТО", old_day), ("ОД ПРЕД НЕДЕЛА", new_listings.window_start(DAY)),
                       ("АА ОД ВЧЕРА", DAY - timedelta(days=1))):
        _price(conn, vs, raw, day=first)
    for raw in ("ЗАОСТАНАТО", "ОД ПРЕД НЕДЕЛА", "АА ОД ВЧЕРА", "НОВО"):
        _price(conn, vs, raw)                                  # all on sale today
    assert sorted(r for _, r in new_listings.new_listings(conn, DAY)) == ["АА ОД ВЧЕРА", "НОВО", "ОД ПРЕД НЕДЕЛА"]
    rows = build_silver_products.target_rows(conn, ["vero"], since=DAY, first_seen_since=new_listings.window_start(DAY))
    assert [r[3] for r in rows] == ["НОВО", "АА ОД ВЧЕРА", "ОД ПРЕД НЕДЕЛА"]  # newest first, not by name
