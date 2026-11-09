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


# real bodies: Gemini's free-tier daily limit (2026-11-06; a poll spent 2h40m
# backing off on it) and a per-minute limit, which is worth retrying
_GEMINI_DAY = {"error": {"code": 429, "status": "RESOURCE_EXHAUSTED", "message":
    "You exceeded your current quota ... Quota exceeded for metric: "
    "generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 500, model: "
    "gemini-3.5-flash-lite, description: Generate content requests per day limit exceeded on Free Tier.",
    "details": [{"@type": "type.googleapis.com/google.rpc.QuotaFailure", "violations": [
        {"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}]}}
_GEMINI_MINUTE = {"error": {"code": 429, "status": "RESOURCE_EXHAUSTED", "message":
    "Quota exceeded for metric: generate_content_free_tier_requests, limit: 15",
    "details": [{"@type": "type.googleapis.com/google.rpc.QuotaFailure", "violations": [
        {"quotaId": "GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}]}]}}


@pytest.mark.parametrize("resp, expected", [
    (_resp(429, _GEMINI_DAY), True),
    (_resp(429, _GEMINI_MINUTE), False),
    (_resp(429, {"error": {"message": "Rate limit reached ... tokens per day (TPD): Limit 200000"}}), True),  # Groq
    (_resp(200, {"error": {"code": 429, "message": "Rate limit exceeded: free-models-per-day"}}), True),  # OpenRouter
    (_resp(500, {"error": {"message": "requests per day"}}), False),  # not a 429
])
def test_is_daily_quota(resp, expected):
    from llm_match import _is_daily_quota
    assert _is_daily_quota(resp) is expected


def _fake_post(monkeypatch, responses):
    import llm_match
    calls = []

    def post(url, **kwargs):
        calls.append(url)
        return responses[min(len(calls), len(responses)) - 1]
    monkeypatch.setattr(llm_match.httpx, "post", post)
    monkeypatch.setattr(llm_match.time, "sleep", lambda s: None)
    return calls


def test_daily_quota_raises_without_retrying(monkeypatch):
    import llm_match
    calls = _fake_post(monkeypatch, [_resp(429, _GEMINI_DAY)])
    with pytest.raises(llm_match.DailyQuotaExhausted, match="429"):  # "429" keeps gold's own check working
        llm_match._post_with_retry("https://x.test")
    assert len(calls) == 1


def test_per_minute_429_still_retries(monkeypatch):
    import llm_match
    ok = httpx.Response(200, json={"ok": True}, request=httpx.Request("POST", "https://x.test"))
    calls = _fake_post(monkeypatch, [_resp(429, _GEMINI_MINUTE), _resp(429, _GEMINI_MINUTE), ok])
    assert llm_match._post_with_retry("https://x.test").json() == {"ok": True}
    assert len(calls) == 3
