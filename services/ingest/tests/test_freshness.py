"""freshness.py's stamp parsers, on the chains' own text as seen live
2026-11-03 (docs/chain-freshness.md). Offline: no probe makes a request here."""
from datetime import datetime

import pytest

import freshness as f


def at(*args) -> datetime:
    return datetime(*args, tzinfo=f.SKOPJE)


@pytest.mark.parametrize("parser, text, expected", [
    (f.parse_kam, "Датум и време на последно ажурирање на цените: 03.11.2026 5:52:24AM\nПромотивна", at(2026, 11, 3, 5, 52, 24)),
    (f.parse_kam, "ажурирање на цените: 16.09.2026 12:07:04 PM", at(2026, 9, 16, 12, 7, 4)),
    (f.parse_ramstore, "<p>Датум и време на последно ажурирање на цените: 03.11.2026 4:00AM</p> <table id=", at(2026, 11, 3, 4, 0)),
    (f.parse_vero, "<tr><td>Последно ажурирање: 3/11/2026 8:02</td></tr>", at(2026, 11, 3, 8, 2)),
    (f.parse_zur, "<div> Датум и време на последното ажурирање: 2026-11-03 10:00:02 </div>", at(2026, 11, 3, 10, 0, 2)),
    (f.parse_zur, "ажурирање: <strong>2026-11-03 10:00:02</strong>", at(2026, 11, 3, 10, 0, 2)),
])
def test_parsers_read_the_chains_stamps(parser, text, expected):
    assert parser(text) == expected


@pytest.mark.parametrize("parser, text", [
    (f.parse_kam, "Промотивна цена 22.10.2026 - 05.11.2026"),  # promo dates are not the update time
    (f.parse_vero, "02/11/2026 - 15/11/2026"),
    (f.parse_zur, "Важи до:<br>30.11.2026"),
])
def test_promo_dates_are_not_stamps(parser, text):
    assert parser(text) is None


def test_api_stamps_are_utc():
    # Montenegro's "timestamp" and Spar's "updated_at" are UTC; 07:00Z is 08:00 in Skopje
    assert f._utc("2026-11-03T07:00:13.006Z") == at(2026, 11, 3, 8, 0, 13, 6000)
    assert f._utc("2026-11-03T10:18:40.000000Z").hour == 11


def test_kam_median_ignores_one_stuck_store():
    # 2026-11-07: store 73's list was stuck at 11-04 while the others were today's
    stuck, today = at(2026, 11, 4, 6, 10, 1), at(2026, 11, 7, 5, 49, 13)
    assert f.median_stamp([stuck, today, at(2026, 11, 7, 6, 20, 7)]) == today
    assert f.median_stamp([None, today]) == today
    assert f.median_stamp([None, None]) is None
