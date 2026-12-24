"""barcode_sightings.py: code helpers, the promotion rule, and the table
round trip (statuses, conflicts, promotion) on a scratch schema."""

import pytest

import barcode_sightings as bs


@pytest.mark.parametrize("code, g14", [
    ("5310001289898", "05310001289898"),
    ("59099611", "00000059099611"),
    (" 3850102522545 ", "03850102522545"),
    ("05449000044709", "05449000044709"),
    ("123456", None),            # not a GTIN length
    ("", None),
    (None, None),
])
def test_gtin14(code, g14):
    assert bs.gtin14(code) == g14


@pytest.mark.parametrize("code, ok", [
    ("5310001289898", True),
    ("5319991811058", True),
    ("5319991811059", False),
    ("59099611", True),          # EAN-8, Dove deo stick
    ("0000059099611", True),     # the same code padded
])
def test_checksum(code, ok):
    assert bs.checksum_ok(code) is ok


@pytest.mark.parametrize("code, yes", [
    ("2000000012345", True),     # in-store weighed goods
    ("0000000000000", True),
    ("20123456", True),          # EAN-8 restricted prefix
    ("212345678901", True),      # 12-digit UPC "2..." = EAN-13 "02..."
    ("0412345678905", True),     # company-internal prefix 04
    ("5310001289898", False),
    ("59099611", False),
])
def test_restricted(code, yes):
    assert bs.restricted(code) is yes


@pytest.mark.parametrize("text, value, unit, pack, agrees", [
    ("Јадро Оригинал Наполитанки 430гр", 430, "g", None, True),
    ("Јадро Оригинал Наполитанки 500гр", 430, "g", None, False),
    ("БЕКУТАН ВЛАЖНИ МАРАМИЦИ 3*72/1", 72, "count", 3, True),
    ("Coca-Cola 1.5L", 1500, "ml", None, True),
    ("Coca-Cola 1.5L", 430, "g", None, False),   # a different unit is a different product
    ("Coca-Cola", 1500, "ml", None, None),        # nothing printed: no say
    (None, 1500, "ml", None, None),
])
def test_size_agrees(text, value, unit, pack, agrees):
    assert bs.size_agrees(text, value, unit, pack) is agrees


def _row(**kw):
    base = dict(gtin14="05310001289898", barcode="5310001289898", kind="retailer_page", source="paket",
                source_url=None, product_text="Нешто 430гр", confidence=0.5, checksum_ok=True,
                gold_id="g", canonical_name="ЈАДРО Наполитанки 430г", gold_status="released",
                size_value=430.0, size_unit="g", package_size=None)
    return base | kw


@pytest.mark.parametrize("rows, ok, why", [
    ([_row(confidence=0.95)], True, "checked local source"),
    ([_row(confidence=0.8), _row(kind="gs1_mk", source="gs1_mk", confidence=0.8)], True, "two local sources"),
    ([_row(confidence=0.8), _row(confidence=0.8, source_url="other page")], False, "not enough"),  # one source twice
    ([_row(confidence=0.5)], False, "not enough"),
    ([_row(kind="regional", source="rs_match", confidence=0.99)], False, "not enough"),  # never alone
    ([_row(kind="image_read", source="image", confidence=0.99)], False, "not enough"),
    ([_row(confidence=0.95, product_text="Нешто 500гр")], False, "size differs"),
    ([_row(confidence=0.95, gold_status="pending")], False, "not released"),
    ([_row(confidence=0.95, checksum_ok=False)], False, "bad checksum"),
    ([_row(confidence=0.95, barcode="2000000012345")], False, "in-store"),
    ([_row(confidence=0.95, canonical_name="ОРЕВИ Рефус 1кг")], False, "loose"),
])
def test_decide(rows, ok, why):
    got, reason = bs.decide(rows)
    assert got is ok and why in reason, reason


def test_sighting_rejects_unknown_kind_and_non_gtins():
    with pytest.raises(ValueError):
        bs.sighting("5310001289898", "rumour", "x")
    assert bs.sighting("12345", "manual", "x") is None
    # 'confirmed' is refresh()'s to give
    assert bs.sighting("5310001289898", "manual", "x", status="confirmed")["status"] == "lead"


def test_round_trip(conn, seed):
    chain = seed.chain("montenegro")
    listing = seed.silver(chain, "ЈАДРО НАПОЛИТАНКИ 430ГР")
    gold = seed.gold("ЈАДРО Наполитанки Оригинал 430г", [listing], status="released", size_value=430, size_unit="g")
    other = seed.gold("ЈАДРО Наполитанки Лешник 430г", status="released", size_value=430, size_unit="g")
    owned = seed.gold("ДАВ Део Стик 50мл", status="released", size_value=50, size_unit="ml")
    seed._insert("gold_product_barcodes", gold_product_id=owned, barcode="0000059099611", source="chain")
    with conn.cursor() as cur:
        # a chain's printed code: follows the listing's gold product
        assert bs.record(cur, "3850102522545", "chain_feed", "montenegro", product_text="ЈАДРО НАПОЛИТАНКИ 430ГР",
                         silver_product_id=listing, confidence=0.9)
        # the owned code written without zeros: confirmed, not a new code
        bs.record(cur, "59099611", "retailer_page", "paket", gold_product_id=owned, confidence=0.8)
        # two sources naming two products: conflict
        bs.record(cur, "5310001289898", "retailer_page", "paket", gold_product_id=gold, confidence=0.95)
        bs.record(cur, "5310001289898", "gs1_mk", "gs1_mk", gold_product_id=other, confidence=0.8)
        # a review said no: stays rejected, and a later lead doesn't undo it
        bs.record(cur, "5319991811058", "regional", "rs_match", gold_product_id=other, status="rejected")
        bs.record(cur, "5319991811058", "regional", "rs_match", gold_product_id=other, confidence=0.9)
        # a missing product id is dropped, not an error
        bs.record(cur, "5319991811058", "manual", "x", gold_product_id="11111111-1111-4111-8111-111111111111")
        bs.refresh(cur)
        cur.execute("select barcode, source, status, gold_product_id::text from barcode_sightings order by barcode, source")
        rows = {(b, s): (st, g) for b, s, st, g in cur.fetchall()}
        assert rows[("3850102522545", "montenegro")] == ("lead", gold)
        assert rows[("59099611", "paket")][0] == "confirmed"
        assert rows[("5310001289898", "paket")][0] == rows[("5310001289898", "gs1_mk")][0] == "conflict"
        assert rows[("5319991811058", "rs_match")][0] == "rejected"
        assert rows[("5319991811058", "x")] == ("lead", None)

        # chain feed alone (0.9) isn't enough; a second local source makes it
        assert not [r for r in bs.promote(cur, apply=True) if r["promote"]]
        bs.record(cur, "3850102522545", "retailer_page", "paket", gold_product_id=gold,
                  product_text="Јадро Оригинал Наполитанки 430гр", confidence=0.8)
        promoted = [r for r in bs.promote(cur, apply=True) if r["promote"]]
        assert [(r["barcode"], r["gold_id"], r["source"]) for r in promoted] == [("3850102522545", gold, "chain")]
        assert promoted[0]["inserted_id"]
        cur.execute("select count(*) from barcode_sightings where gtin14 = '03850102522545' and status = 'confirmed'")
        assert cur.fetchone()[0] == 2
        # a second run finds nothing new
        assert not [r for r in bs.promote(cur, apply=True) if r["promote"]]


def _checked(**kw):
    base = dict(barcode="3850102522545", gold_product_id="", product_name="ЈАДРО Наполитанки Оригинал 430г",
                kind="retailer_page", source="paket", source_url="https://paket.mk/product/x",
                product_text="Јадро Оригинал Наполитанки 430гр", status="lead", confidence="0.95", note="")
    return base | kw


def test_read_checked_needs_every_column(tmp_path):
    f = tmp_path / "c.csv"
    f.write_text("barcode,gold_product_id\n1,2\n", encoding="utf-8")
    with pytest.raises(ValueError, match="missing columns"):
        bs.read_checked(f)


def test_load_checked_and_promote_only_that_file(conn, seed):
    gold = seed.gold("ЈАДРО Наполитанки Оригинал 430г", status="released", size_value=430, size_unit="g")
    renamed = seed.gold("ДАВ Део Стик 75мл", status="released", size_value=75, size_unit="ml")
    outside = seed.gold("ДАВ Крем 50мл", status="released", size_value=50, size_unit="ml")
    with conn.cursor() as cur:
        bs.record(cur, "5310001289898", "retailer_page", "paket", gold_product_id=outside, confidence=0.95)
        rows = [
            _checked(gold_product_id=gold),
            _checked(gold_product_id=renamed, barcode="59099611", product_name="ДАВ Део Стик 50мл"),
            _checked(gold_product_id="11111111-1111-4111-8111-111111111111", barcode="5319991811058"),
        ]
        count, problems = bs.load_checked(cur, rows)
        assert count == 1
        assert "now ДАВ Део Стик 75мл" in problems[0] and "product is gone" in problems[1]
        # the other product's code qualifies too, but isn't in the file
        done = [r["barcode"] for r in bs.promote(cur, apply=True, only={bs.gtin14(r["barcode"]) for r in rows}) if r["promote"]]
        assert done == ["3850102522545"]
        cur.execute("select barcode from gold_product_barcodes")
        assert cur.fetchall() == [("3850102522545",)]
