"""What write_brand_alias may cache. Real cases from the 2026-10-01 clean-up
(see brand_rules.is_cacheable_alias): an alias is a global rule with no chain
or product context, so only text that spells the brand's own name is kept."""

import pytest

from brand_rules import is_alias_spelling
from build_silver_products import known_brand_id, write_brand_alias


@pytest.mark.parametrize("raw, names", [
    ("ZOTT DOO", ["Зот", "Zott"]),
    ("Кока Кола", ["Кока-Кола", "Coca-Cola"]),
    ("COCA COLA", ["Кока-Кола", "Coca-Cola"]),
    ("Водавода", ["Водавода", "Vodavoda"]),
])
def test_spellings_of_the_brand(raw, names):
    assert is_alias_spelling(raw, names)


@pytest.mark.parametrize("raw, names", [
    ("ВОДА", ["Водавода", "Vodavoda"]),
    ("ALOE VERA", ["Гарние", "Garnier"]),
    ("Bejk", ["7Дејс", "7Days"]),
    ("Липа", ["Липа Мил", "Lipa Mil"]),
    ("Шумско", ["Шуми", "Šumi"]),
])
def test_partial_or_unrelated_words_are_not_spellings(raw, names):
    assert not is_alias_spelling(raw, names)


def _aliases(conn):
    return {r[0] for r in conn.execute("select raw_text from brand_aliases")}


def test_write_brand_alias_caches_only_spellings(conn, seed):
    vodavoda = seed.brand("Водавода", "Vodavoda")
    golden_rose = seed.brand("Голден Росе", "Golden Rose")
    garnier = seed.brand("Гарние", "Garnier")

    write_brand_alias(conn, vodavoda, "ВОДАВОДА")
    write_brand_alias(conn, golden_rose, "GOLDEN ROSE")
    write_brand_alias(conn, vodavoda, "ВОДА")         # part of the name
    write_brand_alias(conn, golden_rose, "GR")        # 2-character code
    write_brand_alias(conn, garnier, "ALOE VERA")     # unrelated word

    assert _aliases(conn) == {"ВОДАВОДА", "GOLDEN ROSE"}
    assert known_brand_id(conn, "ВОДАВОДА") == vodavoda
    assert known_brand_id(conn, "ВОДА") is None
    assert known_brand_id(conn, "GR") is None


def test_staging_cache_follows_the_same_rule(conn, seed):
    conn.execute("create table brand_aliases_staging (like public.brand_aliases_staging including all)")
    vodavoda = seed.brand("Водавода", "Vodavoda")
    write_brand_alias(conn, vodavoda, "ВОДА", staging=True)
    write_brand_alias(conn, vodavoda, "VODAVODA", staging=True)
    assert {r[0] for r in conn.execute("select raw_text from brand_aliases_staging")} == {"VODAVODA"}
