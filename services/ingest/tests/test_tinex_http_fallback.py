"""ceni.tinex.mk resets the NAS worker's https connections (since
2026-11-29) while plain http answers: discover() must fall back to http
and build every page URL on it."""

import httpx
import pytest

from adapters import tinex

PAGE = "<p>Прикажи 1 - 100 од 150 артикли</p>"


def _client(https_fails: bool) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.scheme == "https" and https_fails:
            raise httpx.ReadError("[Errno 104] Connection reset by peer", request=request)
        return httpx.Response(200, text=PAGE)

    return httpx.Client(transport=httpx.MockTransport(handler))


@pytest.fixture(autouse=True)
def _two_stores(monkeypatch):
    monkeypatch.setattr(tinex, "STORES", tinex.STORES[:2])
    monkeypatch.setattr(tinex, "FIRST_PAGE_DELAY", 0)
    monkeypatch.setattr(tinex, "BASE", "https://ceni.tinex.mk")


@pytest.mark.parametrize(("https_fails", "scheme"), [(True, "http://"), (False, "https://")])
def test_discover_scheme(https_fails, scheme):
    targets = tinex.discover(_client(https_fails))
    assert len(targets) == 4  # 2 stores x 2 pages
    assert all(url.startswith(scheme) for _, url in targets)


def test_http_base_reraises(monkeypatch):
    monkeypatch.setattr(tinex, "BASE", "http://ceni.tinex.mk")

    def handler(request):
        raise httpx.ConnectError("down", request=request)

    with pytest.raises(httpx.ConnectError):
        tinex.discover(httpx.Client(transport=httpx.MockTransport(handler)))
