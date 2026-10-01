"""Cross-chain variant guard (variant_guard.py), on the 75 hand-reviewed
merge results of the first multi-chain-merge run (2026-10-01): the 3 wrong
merges must be refused with their odd_one_out listing split off, and none of
the 72 correct ones may be refused. No database, no model."""

import json
from pathlib import Path

import pytest

import variant_guard as vg

CASES = json.loads((Path(__file__).parent / "fixtures" / "merge_review_20261001.json").read_text())
WRONG = [c for c in CASES if not c["same_product"]]
RIGHT = [c for c in CASES if c["same_product"]]


def _split(case):
    listings = [(l["chain"], l["raw_string"]) for l in case["listings"]]
    return listings, vg.split_variant_conflicts(listings)


def test_fixture_counts():
    assert (len(CASES), len(WRONG), len(RIGHT)) == (75, 3, 72)


@pytest.mark.parametrize("case", WRONG, ids=lambda c: c["odd_one_out"] + ":" + c["listings"][0]["raw_string"][:20])
def test_wrong_merge_refused_and_odd_one_out_split_off(case):
    listings, groups = _split(case)
    assert len(groups) == 2
    odd = [listings[i][0] for g in groups[1:] for i in g]
    assert odd == [case["odd_one_out"]]


def test_no_correct_merge_refused():
    refused = [[l["raw_string"] for l in c["listings"]] for c in RIGHT if len(_split(c)[1]) > 1]
    assert refused == []


@pytest.mark.parametrize("a,b", [
    ("ПАШТЕТА ПИЛЕШКА 95ГР", "PASTETA PILESKA 95GR"),       # script only
    ("ЧИПС ПАВЛАКА И КРОМИД", "ЧИПС КРОМИД"),                # a chain dropped a word
    ("ЛЕНОР ОРХИДЕА", "ОМЕКНУВАЧ ЛЕНОР ПЕРЛИ ГОЛД ОРХИД"),   # stem + extra words
    ("СОК ЈАГОДА БАНАНА", "СОК БАНАНА ЈАГОДА"),            # word order
])
def test_same_variant_is_not_a_conflict(a, b):
    assert not vg.variant_conflict(a, b)


@pytest.mark.parametrize("a,b", [
    ("ОРИЗ 1КГ", "ЖИТАРИЦИ 1КГ"),
    ("ГРАШОК ПОСЕН", "GRAV POSEN"),
    ("ЈОГУРТ ЈАГОДА", "ЈОГУРТ БАНАНА"),
    ("ЈОГУРТ ЈАГОДА БАНАНА", "ЈОГУРТ ЈАГОДА МАЛИНА"),       # neither side a subset
    ("ВОДА ГАЗИРАНА", "ВОДА НЕГАЗИРАНА"),
    ("ЧОКОЛАДО ТЕМНО", "ЧОКОЛАДО МЛЕЧНО"),
])
def test_different_variants_conflict(a, b):
    assert vg.variant_conflict(a, b)


def test_fold_handles_sparish_latin():
    assert vg.tokens("ЧIPS ШKOLSKA 6H40GR PEЧURKI") == ["cips", "skolska", "6h40gr", "pecurki"]
    assert vg.tokens("ЧИПС ШКОЛСКА ПЕЧУРКИ") == ["cips", "skolska", "pecurki"]


def test_tie_keeps_first_cluster_deterministic():
    groups = vg.split_variant_conflicts([("kam", "ГРАВ"), ("vero", "ГРАШОК")])
    assert groups == [[0], [1]]
