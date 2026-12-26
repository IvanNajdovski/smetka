"""Amaro's price list went down on 2026-12-22; its web shop is the backup, and
only once the last list is too old for the site to carry."""

import json
from datetime import date

import httpx
import pytest

import archiver
import chain_stats
from adapters import amaro
from parsers import UnreadableStoreFile
from parsers import amaro as parser

TODAY = date(2026, 12, 26)
SHOP_ID, (RAW, STORES) = next((i, m) for i, m in parser.shop_matches().items() if 1 < len(m[1]))
STORE = sorted(STORES)[0]


def _item(id_, price="700", regular="700", stock=True):
    return {"id": id_, "name": "Вино", "sku": "123", "is_in_stock": stock, "on_sale": price != regular,
            "prices": {"price": price, "regular_price": regular, "currency_minor_unit": 0}, "categories": []}


def _load(pages):
    return lambda label: pages.get(label)


@pytest.fixture
def manifests(tmp_path, monkeypatch):
    monkeypatch.setattr(archiver, "MANIFESTS", tmp_path)
    monkeypatch.setattr(archiver, "TODAY", TODAY)

    def write(day, label):
        (tmp_path / f"{day}.json").write_text(json.dumps({"chains": {"amaro": {"files": [{"label": label}]}}}))
    return write


@pytest.fixture
def client(monkeypatch):
    def answer(request):
        if "proverkanaceni" in request.url.host:
            raise httpx.ConnectTimeout("timed out")
        return httpx.Response(200, json=[], headers={"x-wp-total": "201"})
    return httpx.Client(transport=httpx.MockTransport(answer))


def test_backup_starts_when_the_site_stops_carrying():
    assert amaro.BACKUP_AFTER_DAYS == chain_stats.CARRY_DAYS


def test_recent_list_keeps_the_failure(manifests, client):
    manifests("2026-12-23", "store=1&page=1")
    with pytest.raises(httpx.ConnectTimeout):
        amaro.discover(client)


@pytest.mark.parametrize("day,label", [("2026-12-22", "store=1&page=1"), ("2026-12-25", "store=1&shop=3")])
def test_old_list_or_a_backup_day_uses_the_shop(manifests, client, day, label):
    manifests(day, label)
    labels = [t[0] for t in amaro.discover(client)]
    assert labels[:3] == ["shop&page=1", "shop&page=2", "shop&page=3"]
    assert labels[3:] == [f"store={s}&shop=3" for s in parser.shop_stores()]
    assert all(archiver.label_store(l) for l in labels[3:])


def test_shop_pages_count_as_complete():
    assert archiver.COMPLETE["amaro"](b"[]") and not archiver.COMPLETE["amaro"](b"<html>down</html>")


def test_matched_product_becomes_the_listing():
    pages = {"shop&page=1": json.dumps([_item(SHOP_ID, "600", "750"), _item(1)]).encode()}
    rows, gone = parser.parse.with_context(b"[]", f"store={STORE}&shop=1", _load(pages))
    assert gone == 0 and len(rows) == 1  # an unmatched product is left out
    r = rows[0]
    assert (r["raw_string"], r["price"], r["regular_price"], r["is_promo"]) == (RAW, 600, 750, True)
    assert r["chain_sku"] is None and r["barcode"] is None


def test_out_of_stock_is_counted_not_stored():
    pages = {"shop&page=1": json.dumps([_item(SHOP_ID, stock=False)]).encode()}
    assert parser.parse.with_context(b"[]", f"store={STORE}&shop=1", _load(pages)) == ([], 1)


@pytest.mark.parametrize("second", [None, b"<html>", b'{"code":"error"}'])
def test_missing_or_broken_page_skips_the_store(second):
    pages = {"shop&page=1": b"[]", **({"shop&page=2": second} if second else {})}
    with pytest.raises(UnreadableStoreFile):
        parser.parse.with_context(b"[]", f"store={STORE}&shop=2", _load(pages))


def test_price_list_pages_still_go_to_the_list_parser():
    with pytest.raises(ValueError, match="no price table"):
        parser.parse.with_context(b"<html></html>", "store=1&page=1", _load({}))


def test_matches_are_one_to_one():
    raws = [raw for raw, _ in parser.shop_matches().values()]
    assert len(raws) == len(set(raws)) > 700
    assert all(stores for _, stores in parser.shop_matches().values())
