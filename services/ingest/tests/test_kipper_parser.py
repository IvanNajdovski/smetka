"""parsers/kipper.py: a store whose archived answer isn't JSON (2026-12-16:
the day's Kipper parse failed with "JSONDecodeError: Expecting value: line 1
column 1") is skipped by parse.py for that day, not the whole chain."""

import json

import pytest

import parse
from parsers import UnreadableStoreFile, kipper

GOOD = json.dumps({"draw": 1, "recordsTotal": "1", "data": [
    {"product_name": "ЛЕБ БЕЛ 500Г", "product_price": "35,00", "product_status": "D"}]}).encode()


@pytest.mark.parametrize("body", [b"", b"   ", b"<html><body>502 Bad Gateway</body></html>", b"0", b"[]"])
def test_unreadable_bodies_raise(body):
    with pytest.raises(UnreadableStoreFile):
        kipper.parse(body)


def test_good_body_parses():
    rows, unavailable = kipper.parse(GOOD)
    assert [r["raw_string"] for r in rows] == ["ЛЕБ БЕЛ 500Г"] and unavailable == 0


def _entry(*labels):
    return {"files": [{"label": f"store={l}", "sha256": l} for l in labels]}


def test_one_bad_store_is_skipped_not_counted(monkeypatch):
    blobs = {"1": GOOD, "2": b""}
    monkeypatch.setattr(parse, "store_lookup", lambda conn, slug: ("chain", {"1": "s1", "2": "s2"}))
    monkeypatch.setattr(parse, "load_blob", lambda sha: blobs[sha])
    _, batch, parsed_stores, _, _ = parse.read_chain_day(None, "kipper", _entry("1", "2"), kipper.parse, None)
    assert parsed_stores == {"s1"}  # store 2 not "read": its spans must not end
    assert list(batch) == [("s1", "ЛЕБ БЕЛ 500Г")]


def test_every_store_bad_fails_the_chain(monkeypatch):
    monkeypatch.setattr(parse, "store_lookup", lambda conn, slug: ("chain", {"2": "s2"}))
    monkeypatch.setattr(parse, "load_blob", lambda sha: b"")
    with pytest.raises(RuntimeError):
        parse.read_chain_day(None, "kipper", _entry("2"), kipper.parse, None)
