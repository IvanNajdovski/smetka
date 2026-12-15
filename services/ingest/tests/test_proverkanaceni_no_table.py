"""Viola failed ingest with "Import html5lib failed": an archived page had no
price table, and pandas.read_html's fallback parser isn't installed. The
archiver now retries such a page instead of storing it, and the parser
names the real problem."""

import httpx
import pytest

import archiver
from parsers import stokomak

NO_TABLE = b"<html><body><p>\xd0\x92\xd0\xb5 \xd0\xbc\xd0\xbe\xd0\xbb\xd0\xb8\xd0\xbc\xd0\xb5</p></body></html>"
EMPTY_STORE = (
    "<html><p>Прикажи 1 - 0 од 0 артикли</p><table><thead><tr>"
    + "".join(f"<th>c{i}</th>" for i in range(10))
    + "</tr></thead><tbody></tbody></table></html>"
).encode()


@pytest.mark.parametrize("body", [NO_TABLE, b""])
def test_page_without_table_names_the_problem(body):
    with pytest.raises(ValueError, match="no price table"):
        stokomak.parse(body)


def test_empty_store_still_parses_to_nothing():
    assert stokomak.parse(EMPTY_STORE) == ([], 0)


@pytest.mark.parametrize("chain", ["stokomak", "zito", "viola", "amaro"])
def test_empty_store_page_counts_as_complete(chain):
    assert archiver.COMPLETE[chain](EMPTY_STORE)
    assert not archiver.COMPLETE[chain](NO_TABLE)


def test_page_without_table_is_refetched_not_archived(monkeypatch):
    monkeypatch.setattr(archiver.time, "sleep", lambda s: None)
    bodies = iter([NO_TABLE, EMPTY_STORE])
    client = httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(200, content=next(bodies))))
    assert archiver.fetch(client, "https://viola.proverkanaceni.mk/?page=1", complete=archiver.COMPLETE["viola"]) == EMPTY_STORE
