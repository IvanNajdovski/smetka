import pytest

from build_gold_products import Cluster, _same_listing, parse_response


@pytest.mark.parametrize("a, b", [
    ("КАФЕ РИО ЕКСТРА", "ЕКСТРА КАФЕ РИО"),        # word order
    ("КАФЕ РИО (КРАТОК РОК)", "КАФЕ РИО"),         # promo words
    ("КАФЕ АКЦИЈА РИО", "КАФЕ РИО"),
    ("ЦРВ. ПИПЕР", "ЦРВЕН ПИПЕР"),                  # abbreviation
])
def test_same_listing(a, b):
    assert _same_listing(a, b)


@pytest.mark.parametrize("a, b", [
    ("ВОДА ГАЗИРАНА 1.5Л", "ВОДА НЕГАЗИРАНА 1.5Л"),  # sparkling vs still
    ("СОК ПОРТОКАЛ", "СОК ЈАБОЛКО"),
])
def test_different_listing(a, b):
    assert not _same_listing(a, b)


def _payload(member: str) -> str:
    return '{"clusters":[{"canonical_name":"X","members":["%s"]}]}' % member


def test_parse_response_plain():
    out = parse_response(_payload("ABC"))
    assert out == [Cluster("X", None, None, False, ["ABC"])]


def test_parse_response_keeps_lone_backslash():
    # Spar writes a letter as a bare backslash: "VE\I" = веѓи
    out = parse_response(_payload("MOLIV ZA VE\\I"))
    assert out[0].members == ["MOLIV ZA VE\\I"]


def test_parse_response_keeps_valid_escapes():
    out = parse_response(_payload("A\\\"B"))
    assert out[0].members == ['A"B']


def test_parse_response_strips_code_fence():
    out = parse_response("```json\n" + _payload("ABC") + "\n```")
    assert out[0].members == ["ABC"]


def test_parse_response_recovers_from_extra_data():
    out = parse_response(_payload("ABC") + "\n\nHope this helps!")
    assert out[0].members == ["ABC"]


def test_parse_response_quotes_bare_id():
    text = ('{"clusters":[{"canonical_name":"X","existing_gold_product_id": a7bbca93-1111-2222-3333-444455556666,'
            '"members":["ABC"]}]}')
    assert parse_response(text)[0].existing_gold_product_id == "a7bbca93-1111-2222-3333-444455556666"


def test_parse_response_garbage_raises():
    with pytest.raises(ValueError):
        parse_response("not json at all")


def test_zegin_expiry_prefix_is_the_same_listing():
    """Zegin lists short-dated stock as "ROK 12.2026 <name>" beside the plain row (2026-11-11)."""
    assert _same_listing("ROK 12.2026 HOLLE 7009 RED BEE", "HOLLE 7009 RED BEE")
    assert _same_listing("ROK HIP.8604 BOROVINKI SO JABOLKO", "HIP.8604 BOROVINKI SO JABOLKO")
    assert not _same_listing("ROK 12.2026 HOLLE 7009 RED BEE", "HOLLE 7399 TROPIC")
