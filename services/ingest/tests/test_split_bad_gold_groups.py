"""The catch-all ("big") rule of split_bad_gold_groups.py. Rows are the
script's tuples; only index 7 (the chain name) matters to is_bucket()."""
import pytest

from split_bad_gold_groups import BIG, KG, is_bucket, price_vouched, size_keys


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


def sized(key, sizeless=False) -> tuple:
    """A member tuple: index 4 the size key, index 10 'states no size'."""
    return (None,) * 4 + (key,) + (None,) * 5 + (sizeless,)


NONE = "(,,1)"


@pytest.mark.parametrize("members, keys", [
    # 2026-11-12: Ramstore "СТЕГАЧИ ЗА КОСА 1/18" got a count; Vero's
    # "СТЕГАЧИ ЗА КОСА" prints none and must not be split off for that
    ([sized("(18,count,1)"), sized(NONE, True)], ["(18,count,1)", None]),
    # loose goods: no size beside a real 1 kg counts as 1 kg
    ([sized(KG), sized(NONE, True)], [KG, KG]),
    # two stated sizes that differ stay different
    ([sized("(38,count,1)"), sized("(76,count,1)")], ["(38,count,1)", "(76,count,1)"]),
])
def test_size_keys(members, keys):
    assert size_keys(members) == keys


def member(brand, key) -> tuple:
    return (None,) * 3 + (brand, key) + (None,) * 6


@pytest.mark.parametrize("members, vouched", [
    # Dim's Milka Leo Go 48g at half the others' price: same product
    ([member("milka", "(48,g,1)"), member("milka", "(48,g,1)")], True),
    ([member("milka", "(48,g,1)"), member("milka", "(96,g,1)")], False),
    ([member("milka", "(48,g,1)"), member(None, "(48,g,1)")], False),
    ([member("dove", None), member("dove", None)], False),
])
def test_price_vouched(members, vouched):
    assert price_vouched(members) is vouched
