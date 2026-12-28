"""store_hours.py: chains' opening-hours text and Google's periods (real values)."""
import pytest

from store_hours import Period, compare, dm_week, google_week, hold_doubtful, parse_day, parse_week_text, zegin_week


@pytest.mark.parametrize("text, want", [
    ("08:00 - 21:30", (Period("08:00", "21:30"),)),
    ("07:30-21:00", (Period("07:30", "21:00"),)),
    ("8:00-21:00", (Period("08:00", "21:00"),)),
    ("7.30-21.30", (Period("07:30", "21:30"),)),
    ("07:30-21.30", (Period("07:30", "21:30"),)),
    ("08:00 – 21:00", (Period("08:00", "21:00"),)),
    ("09:00 -22:00", (Period("09:00", "22:00"),)),
    ("08:00 21:00", (Period("08:00", "21:00"),)),
    ("08:00 - 17.:00", (Period("08:00", "17:00"),)),  # KAM's stray dot
    ("08:00-14:00 и 17:00-21:00", (Period("08:00", "14:00"), Period("17:00", "21:00"))),
    ("07:00 - 00:00", (Period("07:00", "24:00"),)),
    ("неработен ден", ()),
    ("Неработен ден", ()),
    ("", None),
    (None, None),
    ("по договор", None),
    ("21:00 - 08:00", None),  # overnight: not read
])
def test_parse_day(text, want):
    assert parse_day(text) == want


def _p(day, oh, om, ch, cm, cday=None):
    return {"open": {"day": day, "hour": oh, "minute": om},
            "close": {"day": day if cday is None else cday, "hour": ch, "minute": cm}}


def test_google_week_closed_sunday():
    week = google_week({"periods": [_p(d, 8, 0, 21, 30) for d in range(1, 7)]})
    assert week[1] == (Period("08:00", "21:30"),)
    assert week[7] == ()


def test_google_week_sunday_is_iso_7_and_midnight_close():
    week = google_week({"periods": [_p(0, 9, 0, 0, 0, cday=1)]})
    assert week[7] == (Period("09:00", "24:00"),)


def test_google_week_always_open():
    week = google_week({"periods": [{"open": {"day": 0, "hour": 0, "minute": 0}}]})
    assert all(week[d] == (Period("00:00", "24:00"),) for d in range(1, 8))


def test_google_week_none():
    assert google_week(None) is None
    assert google_week({"weekdayDescriptions": []}) is None


def test_compare():
    a = {d: (Period("08:00", "21:00"),) for d in range(1, 7)} | {7: ()}
    assert compare(a, dict(a)) == ("agree", [])
    b = dict(a) | {7: (Period("10:00", "20:00"),)}
    assert compare(a, b) == ("differ", [7])
    assert compare(a, None) == ("site_only", [])
    assert compare(None, b) == ("google_only", [])


_8_22 = (Period("08:00", "22:00"),)


@pytest.mark.parametrize("text, want", [
    ("пон-саб 08:00 – 22:00", {d: _8_22 for d in range(1, 7)}),  # Sunday unknown
    ("пон-саб 08:00 – 22:00 недела: 10:00 – 20:00",
     {d: _8_22 for d in range(1, 7)} | {7: (Period("10:00", "20:00"),)}),
    ("пон-саб 08:00 – 22:00 недела: 08:00 – 22:00", {d: _8_22 for d in range(1, 8)}),
    ("пон-пет 08-21, сабота 08-15, недела неработен ден",
     {d: (Period("08:00", "21:00"),) for d in range(1, 6)} | {6: (Period("08:00", "15:00"),), 7: ()}),
])
def test_parse_week_text(text, want):
    assert parse_week_text(text) == want


def test_zegin_week():
    assert zegin_week("Понеделник-Петок: 07:00 - 21:00 Сабота: 08:00 -22:00 Недела: / Празници: 08:00 - 16:00") == {
        **{d: (Period("07:00", "21:00"),) for d in range(1, 6)}, 6: (Period("08:00", "22:00"),), 7: ()}
    # the same time twice: round the clock
    assert zegin_week("Понеделник-Петок: 07:00 - 07:00 Сабота: 07:00 - 07:00 Недела: 08:00 – 21:00 Празници: /") == {
        **{d: (Period("00:00", "24:00"),) for d in range(1, 7)}, 7: (Period("08:00", "21:00"),)}


def test_dm_week_closed_on_the_day_it_leaves_out():
    week = dm_week([{"weekDay": d, "timeRanges": [{"opening": "10:00", "closing": "22:00"}]} for d in range(1, 7)])
    assert week[1] == (Period("10:00", "22:00"),) and week[7] == ()


def test_hold_doubtful():
    week = {1: (Period("08:00", "21:00"),)}
    rows = [{"g_place_id": pid, "g_name": name, "g_status": "OPERATIONAL", "g_week": week} for pid, name in (
        ("a", "Веро 2"), ("a", "Веро 2"), ("b", "Пакомак машина за рециклирање Т.Ц. Тинекс Лиса"), ("c", "Тинекс"))]
    hold_doubtful(rows)
    assert [r["g_week"] for r in rows] == [None, None, None, week]
    assert [r.get("g_how") for r in rows] == ["shared_place", "shared_place", "not_a_store", None]
