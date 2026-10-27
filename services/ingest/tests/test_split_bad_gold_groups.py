"""The catch-all ("big") rule of split_bad_gold_groups.py. Rows are the
script's tuples; only index 7 (the chain name) matters to is_bucket()."""
import pytest

from split_bad_gold_groups import BIG, is_bucket


def rows(*chains: str) -> list[tuple]:
    return [(None,) * 7 + (ch,) for ch in chains]


SEVEN = ("Vero", "KAM", "Ramstore", "Zito", "Stokomak", "Spar", "Kipper")


@pytest.mark.parametrize("members, bucket", [
    # 2026-10-25: products sold at every chain were split every morning
    # (Nescafe Gold 75g, Brilijant 1l, Argeta 95g: one listing per chain)
    (rows(*SEVEN), False),
    # Milka Noisette 80g: Vero also lists a short-dated copy
    (rows(*SEVEN, "Vero"), False),
    # same-chain reworded duplicates of one product stay together
    (rows("Vero", "Vero", "Vero"), False),
    # a catch-all: many listings from few chains
    (rows("Vero", "Vero", "Vero", "KAM", "KAM", "KAM", "Zito"), True),
    (rows(*["Spar"] * 9), True),
    # below the size where a bucket is suspected at all
    (rows("Vero", "Vero", "KAM", "KAM", "KAM", "KAM"), False),
])
def test_is_bucket(members, bucket):
    assert is_bucket(members) is bucket


def test_big_is_the_row_floor():
    assert not is_bucket(rows(*["Vero"] * (BIG - 1)))
    assert is_bucket(rows(*["Vero"] * BIG))
