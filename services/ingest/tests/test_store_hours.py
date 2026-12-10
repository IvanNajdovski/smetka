"""store_hours.py: chains' opening-hours text and Google's periods (real values)."""
import pytest

from store_hours import Period, compare, google_week, parse_day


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
