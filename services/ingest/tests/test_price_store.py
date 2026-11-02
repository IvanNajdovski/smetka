"""price_store.write_chain_day: whatever order days are written in, the
view gives back exactly the daily rows, and the spans are the ones a
date-order run produces (docs/price-storage.md)."""
import random
from datetime import date, timedelta

import pytest

from price_store import write_chain_day

D0 = date(2026, 9, 1)


def _row(store_id, raw, price, promo=False):
    return {"store_id": store_id, "raw_string": raw, "price": price, "unit_price": None, "regular_price": None,
            "discount_pct": None, "is_promo": promo, "promo_start": None, "promo_end": None, "in_stock": True,
            "description": None, "barcode": None, "chain_sku": None}


def _write(conn, chain, days, order):
    """days: {day_offset: {store_id: {raw: price}}} (a store present with {} = empty file)."""
    for off in order:
        stores = days[off]
        rows = [_row(s, raw, price) for s, listing in stores.items() for raw, price in listing.items()]
        write_chain_day(conn, chain, D0 + timedelta(days=off), rows, set(stores))


def _view(conn, chain):
    return sorted(conn.execute(
        """select v.store_id::text, v.raw_string, v.observed_on::date, v.price from price_observations_v v
           join stores st on st.id = v.store_id where st.chain_id = %s""", (chain,)).fetchall())


def _expected(days):
    return sorted((s, raw, D0 + timedelta(days=off), price)
                  for off, stores in days.items() for s, listing in stores.items() for raw, price in listing.items())


def _spans(conn, chain):
    return sorted(conn.execute(
        """select st.id::text, r.raw_string, pp.price, l.first_seen, l.last_seen from price_stores l
           join prices pp on pp.id = l.price_id join raw_products r on r.id = pp.raw_product_id
           join stores st on st.store_no = l.store_no where pp.chain_id = %s""", (chain,)).fetchall())


@pytest.fixture
def chain_stores(conn, seed):
    def make(n):
        chain = seed.chain(f"pricetest{random.randrange(10**9)}")
        return chain, [seed.store(chain) for _ in range(n)]
    return make


def _check(conn, chain_stores, days_for, orders):
    """Writes the same data in each order into a fresh chain; all must agree."""
    results = []
    for order in orders:
        chain, stores = chain_stores(2)
        days = days_for(stores)
        _write(conn, chain, days, order)
        assert _view(conn, chain) == _expected(days), f"order {order}"
        label = {stores[0]: "A", stores[1]: "B"}
        results.append(sorted((label[s], *rest) for s, *rest in _spans(conn, chain)))
    for r in results[1:]:
        assert r == results[0]
    return results[0]


def test_unchanged_price_is_one_span_and_a_change_starts_another(conn, chain_stores):
    spans = _check(conn, chain_stores, lambda s: {0: {s[0]: {"MLEKO": 50}}, 1: {s[0]: {"MLEKO": 50}}, 2: {s[0]: {"MLEKO": 55}}},
                   [[0, 1, 2], [2, 1, 0], [1, 2, 0]])
    assert [(r, float(p), a.day, b.day) for _, r, p, a, b in spans] == [("MLEKO", 50.0, 1, 2), ("MLEKO", 55.0, 3, 3)]


def test_listing_missing_for_a_day_ends_its_span(conn, chain_stores):
    spans = _check(conn, chain_stores,
                   lambda s: {0: {s[0]: {"LEB": 30, "SOL": 20}}, 1: {s[0]: {"SOL": 20}}, 2: {s[0]: {"LEB": 30, "SOL": 20}}},
                   [[0, 1, 2], [2, 0, 1], [1, 0, 2]])
    assert [(r, a.day, b.day) for _, r, _, a, b in spans] == [("LEB", 1, 1), ("LEB", 3, 3), ("SOL", 1, 3)]


def test_unarchived_day_does_not_split_a_span(conn, chain_stores):
    # the store's file for day 1 isn't in the archive: day 1 isn't a store day
    spans = _check(conn, chain_stores, lambda s: {0: {s[0]: {"LEB": 30}}, 2: {s[0]: {"LEB": 30}}}, [[0, 2], [2, 0]])
    assert [(r, a.day, b.day) for _, r, _, a, b in spans] == [("LEB", 1, 3)]


def test_empty_store_file_ends_every_span(conn, chain_stores):
    spans = _check(conn, chain_stores, lambda s: {0: {s[0]: {"LEB": 30}}, 1: {s[0]: {}}, 2: {s[0]: {"LEB": 30}}},
                   [[0, 1, 2], [0, 2, 1]])
    assert [(a.day, b.day) for *_, a, b in spans] == [(1, 1), (3, 3)]


def test_stores_share_a_price_but_keep_their_own_dates(conn, chain_stores):
    spans = _check(conn, chain_stores,
                   lambda s: {0: {s[0]: {"KOLA": 89}}, 1: {s[0]: {"KOLA": 89}, s[1]: {"KOLA": 89}}, 2: {s[0]: {"KOLA": 85}, s[1]: {"KOLA": 89}}},
                   [[0, 1, 2], [2, 1, 0]])
    assert [(st, float(p), a.day, b.day) for st, _, p, a, b in spans] == [("A", 85.0, 3, 3), ("A", 89.0, 1, 2), ("B", 89.0, 2, 3)]
    assert conn.execute("select count(*) from prices where raw_product_id in (select id from raw_products where raw_string='KOLA')").fetchone()[0] == 4


def test_reparse_with_a_corrected_price_replaces_the_day(conn, chain_stores):
    chain, stores = chain_stores(1)
    s = stores[0]
    _write(conn, chain, {0: {s: {"JOGURT": 25}}, 1: {s: {"JOGURT": 99}}, 2: {s: {"JOGURT": 25}}}, [0, 1, 2])
    _write(conn, chain, {1: {s: {"JOGURT": 25}}}, [1])  # a parser fix, day 1 re-parsed
    assert _view(conn, chain) == _expected({0: {s: {"JOGURT": 25}}, 1: {s: {"JOGURT": 25}}, 2: {s: {"JOGURT": 25}}})
    assert [(a.day, b.day) for *_, a, b in _spans(conn, chain)] == [(1, 3)]


def test_reparse_of_the_same_day_changes_nothing(conn, chain_stores):
    chain, stores = chain_stores(1)
    days = {0: {stores[0]: {"A": 1, "B": 2}}, 1: {stores[0]: {"A": 1}}}
    _write(conn, chain, days, [0, 1])
    before = _spans(conn, chain)
    _write(conn, chain, days, [1, 0, 1])
    assert _spans(conn, chain) == before and _view(conn, chain) == _expected(days)


def test_random_histories_in_any_order(conn, chain_stores):
    rnd = random.Random(20261103)
    for trial in range(6):
        def days_for(s, trial=trial):
            rnd = random.Random(trial)  # the same history for every order
            out = {}
            for off in rnd.sample(range(12), 9):  # 3 unarchived days
                out[off] = {st: {raw: rnd.choice([10, 10, 10, 12]) for raw in ("A", "B", "C") if rnd.random() > 0.2}
                            for st in s if rnd.random() > 0.15}
            return out
        offs = sorted(days_for(["x", "y"]).keys())
        shuffled = offs[:]
        rnd.shuffle(shuffled)
        _check(conn, chain_stores, days_for, [offs, list(reversed(offs)), shuffled])
