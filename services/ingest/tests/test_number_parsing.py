"""Per-chain number parsing. Every chain formats numbers differently
(CLAUDE.md: "check a new chain's own number format live"), so each parser
keeps its own _num and each gets its own table."""

import pytest

from parsers import ceni_zur, dm_mk, kam
import parse_hr


@pytest.mark.parametrize("text, expected", [
    ("2,900.00", 2900.0),   # comma is THOUSANDS here, not a decimal comma
    ("1,299", 1299.0),
    ("59.50", 59.5),
    ("120", 120.0),
    ("", None),
    ("   ", None),
    ("n/a", None),
])
def test_ceni_zur_num(text, expected):
    assert ceni_zur._num(text) == expected


@pytest.mark.parametrize("text, expected", [
    ("1.199ден.", 1199.0),  # period is thousands when 3 digits follow
    ("59,50", 59.5),
    ("59,50 ден.", 59.5),
    ("59.50", 59.5),
    ("1.199.000", 1199000.0),
    (None, None),
    ("", None),
])
def test_kam_num(text, expected):
    assert kam._num(text) == expected


@pytest.mark.parametrize("text, expected", [
    ("2.999", 2999.0),      # OCR reads the thousands comma as a period
    ("1,799", 1799.0),
    ("1,799.00", 1799.0),
    ("1499.50", 1499.5),
    (".", None),            # bare OCR junk
    ("", None),
    (None, None),
])
def test_dm_mk_num(text, expected):
    assert dm_mk._num(text) == expected


@pytest.mark.parametrize("value, expected", [
    ("2,99", 2.99),         # Lidl HR: comma decimal
    ("12,00", 12.0),
    ("1,234.56", 1234.56),
    ("3.49", 3.49),
    ("abc", None),
    (None, None),
])
def test_parse_hr_num(value, expected):
    assert parse_hr._num(value) == expected


def test_parse_hr_num_rejects_absurd_values():
    assert parse_hr._num("999999999999") is None


@pytest.mark.xfail(
    reason="kam._num raises ValueError on a bare '.' (text with no digits, e.g. 'ден.'): "
    "the regex matches the period, rstrip('.') leaves '' and float('') fails. "
    "Behavior left as is per the task brief",
    raises=ValueError, strict=True,
)
def test_kam_num_no_digits_returns_none():
    assert kam._num("ден.") is None


@pytest.mark.xfail(
    reason="parse_hr._num treats a one-digit comma tail as thousands, so '0,5' "
    "(a Lidl NETO_KOLIČINA like half a litre) gives 5.0, not 0.5. "
    "Behavior left as is per the task brief",
    strict=True,
)
def test_parse_hr_num_one_digit_decimal_comma():
    assert parse_hr._num("0,5") == 0.5
