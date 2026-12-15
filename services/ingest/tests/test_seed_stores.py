"""seed_stores.upsert_stores runs every day: it must not wipe coordinates
geocode_stores.py found (a chain's feed has none). On 2026-11-24 every
geocoded pin (583 stores) was gone, only KAM's feed coordinates survived."""

from seed_stores import upsert_stores


def _store(conn, chain_id):
    return conn.execute(
        "select lat, lng, geocode_confidence from stores where chain_id = %s", (chain_id,)
    ).fetchone()


def test_daily_reseed_keeps_geocoded_coordinates(conn, seed):
    chain = seed.chain("vero")
    row = {"external_id": "9", "name": "ВЕРО 9", "address": "Бул. Кочо Рацин бр.1", "city": "Центар"}
    upsert_stores(conn, chain, [row])
    conn.execute("update stores set lat = 41.99, lng = 21.43, geocode_confidence = 0.9 where chain_id = %s", (chain,))
    upsert_stores(conn, chain, [row])
    assert tuple(map(float, _store(conn, chain))) == (41.99, 21.43, 0.9)


def test_feed_coordinates_win_and_drop_the_geocode_confidence(conn, seed):
    chain = seed.chain("kam")
    upsert_stores(conn, chain, [{"external_id": "1", "name": "КАМ 1", "address": "-", "city": "Скопје"}])
    conn.execute("update stores set lat = 41.0, lng = 21.0, geocode_confidence = 0.3 where chain_id = %s", (chain,))
    upsert_stores(conn, chain, [{"external_id": "1", "name": "КАМ 1", "address": "-", "city": "Скопје",
                                 "lat": 42.0, "lng": 21.5}])
    lat, lng, conf = _store(conn, chain)
    assert (float(lat), float(lng), conf) == (42.0, 21.5, None)
    assert conn.execute("select geocode_source from stores where chain_id = %s", (chain,)).fetchone()[0] == "feed"


def test_daily_reseed_keeps_a_town_found_for_a_label_only_store(conn, seed):
    chain = seed.chain("stokomak")
    row = {"external_id": "k2", "name": "КАРПОШ 2", "address": "КАРПОШ 2", "city": "КАРПОШ 2"}
    upsert_stores(conn, chain, [row])
    conn.execute("update stores set city = 'Скопје' where chain_id = %s", (chain,))
    upsert_stores(conn, chain, [row])
    upsert_stores(conn, chain, [row | {"city": ""}])
    assert conn.execute("select city from stores where chain_id = %s", (chain,)).fetchone()[0] == "Скопје"
    upsert_stores(conn, chain, [row | {"city": "Тетово"}])  # a real town from the chain wins
    assert conn.execute("select city from stores where chain_id = %s", (chain,)).fetchone()[0] == "Тетово"


def test_daily_reseed_keeps_a_street_filled_in_for_a_label_only_store(conn, seed):
    """Kipper, Spar, Zito and Dim send the label as the address; the streets
    site_store_pins.py found (2026-11-29) must survive the next morning."""
    chain = seed.chain("kipper")
    row = {"external_id": "170", "name": "Kipper 170 – Batincë", "address": "Kipper 170 – Batincë", "city": "Batincë"}
    upsert_stores(conn, chain, [row])
    conn.execute("update stores set address = 'Fshati Batincë' where chain_id = %s", (chain,))
    upsert_stores(conn, chain, [row])
    upsert_stores(conn, chain, [row | {"address": ""}])
    assert conn.execute("select address from stores where chain_id = %s", (chain,)).fetchone()[0] == "Fshati Batincë"
    upsert_stores(conn, chain, [row | {"address": "ул. Нова 1"}])  # a real address from the chain wins
    assert conn.execute("select address from stores where chain_id = %s", (chain,)).fetchone()[0] == "ул. Нова 1"


def test_daily_reseed_keeps_a_location_a_person_set(conn, seed):
    """A pin and street moved by hand in the admin (geocode_source 'manual')
    survive the chain's feed, coordinates included (KAM's roster has them)."""
    chain = seed.chain("kam")
    row = {"external_id": "7", "name": "КАМ 7", "address": "ул. Стара 1", "city": "Скопје", "lat": 42.0, "lng": 21.5}
    upsert_stores(conn, chain, [row])
    conn.execute("""update stores set lat = 41.977132, lng = 21.443735, geocode_source = 'manual',
                    geocode_confidence = 1, address = 'ул. Нова 2' where chain_id = %s""", (chain,))
    upsert_stores(conn, chain, [row])
    lat, lng, conf = _store(conn, chain)
    assert (float(lat), float(lng), float(conf)) == (41.977132, 21.443735, 1.0)
    assert conn.execute("select geocode_source, address from stores where chain_id = %s", (chain,)).fetchone() == ("manual", "ул. Нова 2")
