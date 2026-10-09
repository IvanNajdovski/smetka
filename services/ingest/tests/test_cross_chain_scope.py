"""cross-chain-merge sends only blocks with an unbranded product; branded
pairs are multi-chain-merge's (added 2026-10-09)."""

from build_gold_products import groups_with_unbranded


def _row(gid, brand_id):
    # id, name, name_en, category_id, unit_type, size_value, package_size, brand_id
    return (gid, "x", "x", "cat", "weight", 500, 1, brand_id)


def test_only_blocks_with_an_unbranded_product_are_sent():
    branded_only = [_row("a", "b1"), _row("b", "b1")]
    mixed = [_row("c", None), _row("d", "b2")]  # unbranded listing, branded match: keep both
    unbranded = [_row("e", None), _row("f", None)]
    assert groups_with_unbranded([branded_only, mixed, unbranded]) == [mixed, unbranded]
