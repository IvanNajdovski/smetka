"""set_values: silver set_kind from the raw text, gold from its members
(gift beats bundle: one chain naming the free cup is enough)."""

from set_values import sync


def _kind(conn, table, id_):
    return conn.execute(f"select set_kind from {table} where id = %s", (id_,)).fetchone()[0]


def test_set_kind_on_silver_and_gold(conn, seed):
    ch = seed.chain("vero")
    gift = seed.silver(ch, "НЕСКАФЕ КЛАСИК 200ГР+ПОДАРОК ЧАША")
    bundle = seed.silver(ch, "ТИКВЕШ СЕТ СМЕДЕРЕВКА 2X1Л + КОЖУВЧАНКА 2X1.5Л")
    plain = seed.silver(ch, "ВОДКА ФИНЛАНДИЈА 0.7Л")
    both = seed.gold("сет", members=[gift, bundle])
    one = seed.gold("водка", members=[plain])
    sync(conn)
    assert [_kind(conn, "silver_products", s) for s in (gift, bundle, plain)] == ["gift", "bundle", None]
    assert (_kind(conn, "gold_products", both), _kind(conn, "gold_products", one)) == ("gift", None)
    # the gift member leaves: the gold product is a bundle on the next run
    conn.execute("delete from silver_products_gold_product where silver_product_id = %s", (gift,))
    sync(conn)
    assert _kind(conn, "gold_products", both) == "bundle"
