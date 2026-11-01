from silver_offline import pending_raws


def test_pending_raws_skips_silver_and_staging(conn, seed):
    chain = seed.chain("spar_test")
    other = seed.chain("vero_test")
    seed.silver(chain, "IN SILVER")
    seed._insert("silver_products_staging", chain_id=chain, raw_string="IN STAGING", canonical_name="x")
    seed.silver(other, "NEW")  # another chain's silver doesn't count
    assert pending_raws(conn, "spar_test", ["IN SILVER", "IN STAGING", "NEW"]) == ["NEW"]
