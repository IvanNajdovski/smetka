import httpx
import pytest

from audit_silver_products import is_grounded
from enrich_barcodes import parse_response as parse_barcode_response
from llm_match import _embedded_error_code


def _resp(status: int, body) -> httpx.Response:
    if isinstance(body, (dict, list)):
        return httpx.Response(status, json=body)
    return httpx.Response(status, content=body)


@pytest.mark.parametrize("resp, expected", [
    (_resp(200, {"error": {"code": 429, "message": "rate limited"}}), 429),  # OpenRouter wraps 429 in a 200
    (_resp(200, {"error": {"code": 503}}), 503),
    (_resp(200, {"choices": []}), None),
    (_resp(200, {"error": "string, not an object"}), None),
    (_resp(200, [1, 2]), None),
    (_resp(200, b"<html>not json</html>"), None),
    (_resp(429, {"error": {"code": 429}}), None),  # real status codes are handled elsewhere
])
def test_embedded_error_code(resp, expected):
    assert _embedded_error_code(resp) == expected


def test_barcode_parse_response_extra_data_recovery():
    good = '{"matches":[{"mk_id":"a","rs_barcode":"123"}]}'
    assert parse_barcode_response(good) == [("a", "123")]
    assert parse_barcode_response(good + "\nExplanation: ...") == [("a", "123")]
    assert parse_barcode_response("```json\n" + good + "\n```") == [("a", "123")]
    with pytest.raises(ValueError):
        parse_barcode_response("{broken")


@pytest.mark.parametrize("candidate, raw", [
    ("Saveks", "САВЕКС ЦРНО ЧАЈ 20/1"),      # Latin brand, Cyrillic raw
    ("Lighthouse", "Лајтхаус ЛАМПА"),       # phonetic Cyrillic
    ("Сирење бело", "SIREWE BELO 200GR"),
    ("", "anything"),
])
def test_is_grounded_good(candidate, raw):
    assert is_grounded(candidate, raw)[0]


@pytest.mark.parametrize("candidate, raw", [
    ("Автомобилска гума Michelin", "ЈОГУРТ ВЕРЕ 1.5Л"),   # cross-row content swap
    ("Samurai чепкалки", "СТИЛЕТО ШТИПКИ ЗА ЗАБИ"),
])
def test_is_grounded_bad(candidate, raw):
    grounded, score = is_grounded(candidate, raw)
    assert not grounded and score < 55
