"""bonus_values: a bonus pack's free part on silver (from the parser, only
while the stored size is the total) and on gold (when all members agree)."""

from bonus_values import sync


def _bonus(conn, table, id_):
    v = conn.execute(f"select bonus_value from {table} where id = %s", (id_,)).fetchone()[0]
    return None if v is None else float(v)


def test_bonus_from_parser_and_agreeing_members(conn, seed):
    ch = seed.chain("vero")
    a = seed.silver(ch, "ПУКАНКИ ЈУМИС КОФА 200ГР+40ГР", size_value=240, size_unit="g")
    b = seed.silver(ch, "ЈУМИС ПУКАНКИ 200гр+40гр ГРАТИС", size_value=240, size_unit="g")
    hand = seed.silver(ch, "ЕМСАЛ 750МЛ+250МЛ", size_value=750, size_unit="ml")  # size set by hand: no bonus
    plain = seed.silver(ch, "ЈУМИС ПУКАНКИ 200ГР", size_value=200, size_unit="g")
    both = seed.gold("ЈУМИС 200г + 40г", members=[a, b], size_value=240, size_unit="g")
    mixed = seed.gold("ЈУМИС", members=[plain, hand], size_value=200, size_unit="g")
    sync(conn)
    assert (_bonus(conn, "silver_products", a), _bonus(conn, "silver_products", hand)) == (40.0, None)
    assert (_bonus(conn, "gold_products", both), _bonus(conn, "gold_products", mixed)) == (40.0, None)
    # the size changed by hand later: the bonus goes on the next run
    conn.execute("update silver_products set size_value = 200 where id = any(%s::uuid[])", ([a, b],))
    sync(conn)
    assert (_bonus(conn, "silver_products", a), _bonus(conn, "gold_products", both)) == (None, None)
