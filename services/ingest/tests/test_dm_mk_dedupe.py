"""dm.mk lists every product twice on its own flyer table (2026-11-05)."""
from parsers.dm_mk import dedupe_rows


def _row(sku, name, price="85 ден."):
    return {"sku": sku, "name": name, "price": price}


def test_one_row_per_sku_best_reading_kept():
    rows = [_row("157338", "ЏОАНА КОЛОР ШАМПОН КАФЕНА 11 35Г"), _row("157338", "ЏОАНА КОЛОР ШАМПОН КАФЕНА 35Г", "Во ден."),
            _row("156405", "ЈОАНА КОЛОР ШАМПОН ПЛАВА 35Г"), _row("156405", "ЏОАНА КОЛОР ШАМПОН ПЛАВА 35Г")]
    out = dedupe_rows(rows)
    assert [r["sku"] for r in out] == ["157338", "156405"]
    assert out[0]["name"] == "ЏОАНА КОЛОР ШАМПОН КАФЕНА 11 35Г"  # the one with a readable price


def test_unreadable_code_dropped_only_when_it_repeats_a_row():
    rows = [_row("162479", "ЏОАНА КОЛОР ШАМПОН КОСТЕН КАФЕНА 10 35/"),
            _row(None, 'КОСА П16а479-" ЏОАНА КОЛОР ШАМПОН КОСТЕН КАФЕНА 10 35/'),
            _row(None, "ГЛАММ ЧЕШЕЛ ЗА КОСА СО ГУМИРАНА РАЧКА")]
    out = dedupe_rows(rows)
    assert [r["name"] for r in out] == ["ЏОАНА КОЛОР ШАМПОН КОСТЕН КАФЕНА 10 35/", "ГЛАММ ЧЕШЕЛ ЗА КОСА СО ГУМИРАНА РАЧКА"]
