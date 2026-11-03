"""archiver.fetch/fetch_all: backing off on 429/503 and keeping the
targets' order with several workers (2026-11-03). Offline: httpx.MockTransport."""
import httpx

import archiver


def client(handler):
    return httpx.Client(transport=httpx.MockTransport(handler))


def test_429_waits_and_retries(monkeypatch):
    monkeypatch.setattr(archiver.time, "sleep", lambda s: None)
    paused = []
    monkeypatch.setattr(archiver.Throttle, "pause", lambda self, s: paused.append(s))
    calls = iter([httpx.Response(429, headers={"Retry-After": "7"}), httpx.Response(503), httpx.Response(200, content=b"ok")])
    assert archiver.fetch(client(lambda req: next(calls)), "https://x/1") == b"ok"
    assert paused == [7, archiver.THROTTLE_BACKOFF * 2]  # Retry-After first, then the backoff
    assert archiver._retry_after(httpx.Response(429, headers={"Retry-After": "7"}), 0) == 7
    assert archiver._retry_after(httpx.Response(503), 1) == archiver.THROTTLE_BACKOFF * 2


def test_throttling_gives_up_after_its_retries(monkeypatch):
    monkeypatch.setattr(archiver.time, "sleep", lambda s: None)
    monkeypatch.setattr(archiver.Throttle, "wait", lambda self: None)
    n = {"calls": 0}

    def always_429(req):
        n["calls"] += 1
        return httpx.Response(429)

    try:
        archiver.fetch(client(always_429), "https://x/1")
        raise AssertionError("expected an error")
    except httpx.HTTPStatusError:
        pass
    assert n["calls"] == archiver.THROTTLE_RETRIES + archiver.RETRIES


def test_fetch_all_keeps_order_with_workers(monkeypatch):
    monkeypatch.setattr(archiver.time, "sleep", lambda s: None)
    targets = [(f"page={i}", f"https://x/{i}") for i in range(40)]

    def handler(req):
        if req.url.path == "/13":
            return httpx.Response(404)
        return httpx.Response(200, content=req.url.path.encode())

    out = archiver.fetch_all(client(handler), targets, workers=4)
    assert [c for c, _ in out[:13]] == [f"/{i}".encode() for i in range(13)]
    assert out[13][0] is None and isinstance(out[13][1], httpx.HTTPStatusError)
    assert out[39][0] == b"/39"
