import httpx
import pytest

from audit_silver_products import is_grounded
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
