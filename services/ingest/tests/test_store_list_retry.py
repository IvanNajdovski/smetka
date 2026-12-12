"""proverkanaceni.mk and ceni.zur.mk sometimes answer 200 with an empty body.
list_stores used to crash with "'NoneType' object has no attribute
'find_all'" (whole chain's discovery failed); now it retries, and fails with
a readable message only if the page never comes back."""

import httpx
import pytest

from adapters import ceni_zur, stokomak

STOKOMAK_PAGE = '<html><select name="org"><option value="">Одберете</option><option value="7">Центар</option></select></html>'
ZUR_PAGE = '<html><select id="org-list"><option value="3">Аеродром</option></select></html>'


def _client(bodies: list[str]) -> httpx.Client:
    it = iter(bodies)
    return httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(200, text=next(it))))


@pytest.fixture(autouse=True)
def _no_sleep(monkeypatch):
    monkeypatch.setattr(stokomak.time, "sleep", lambda s: None)


@pytest.mark.parametrize(
    ("list_stores", "page", "external_id"),
    [
        (lambda c: stokomak.list_stores(c, "https://x.proverkanaceni.mk"), STOKOMAK_PAGE, "7"),
        (lambda c: ceni_zur.list_stores(c, "https://ceni.zur.mk/"), ZUR_PAGE, "3"),
    ],
)
def test_blank_page_is_retried(list_stores, page, external_id):
    stores = list_stores(_client(["", page]))
    assert [s["external_id"] for s in stores] == [external_id]


def test_always_blank_fails_readably():
    with pytest.raises(RuntimeError, match="no store dropdown"):
        stokomak.list_stores(_client([""] * stokomak.TRIES), "https://x.proverkanaceni.mk")


def test_cut_off_page_one_is_retried():
    full = '<html>Прикажи 1 - 100 од 250 артикли</html>'
    targets = stokomak.discover(_client([STOKOMAK_PAGE, "<html><table>", full]), "https://x.proverkanaceni.mk")
    assert len(targets) == 3  # 250 items -> 3 pages, not 1
