"""Per-chain number parsing. Every chain formats numbers differently
(CLAUDE.md: "check a new chain's own number format live"), so each parser
keeps its own _num and each gets its own table."""

import pytest

from parsers import atanasovski, ceni_zur, coslovemetics, dm_mk, kam, reptil, stokomak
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
    ("46 ден.", 46.0),         # proverkanaceni.mk software (Stokomak, Zito, Viola, Amaro, Tinex)
    ("1799 ден.", 1799.0),     # no thousands separator (Tinex, 2026-11-15)
    ("1150.00 ден.", 1150.0),
    ("59,50", 59.5),
    ("", None),
])
def test_proverkanaceni_num(text, expected):
    assert stokomak._num(text) == expected


def test_proverkanaceni_unit_price():
    assert stokomak._unit_price("100г = 11.50 ден.") == 11.5


@pytest.mark.parametrize("text, expected", [
    ("1,300.00 ден", 1300.0),  # comma is THOUSANDS here, like ceni_zur
    ("200.00 ден", 200.0),
    ("399.00 den", 399.0),     # Latin-typed currency suffix on some rows
    ("220", 220.0),            # one real row has a bare number
    ("", None),
    (None, None),
])
def test_atanasovski_num(text, expected):
    assert atanasovski._num(text) == expected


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


@pytest.mark.parametrize("text, expected", [
    ('"ЈШАУМА ШАМПОН 400МЛ', "ШАУМА ШАМПОН 400МЛ"),
    ('"ЏБАТИСТЕ СУВ ШАМПОН ФРЕШ 200МЛ', "БАТИСТЕ СУВ ШАМПОН ФРЕШ 200МЛ"),
    ('"ЏЈОАНА КОЛОР ШАМПОН ПЛАВА 35Г', "ЈОАНА КОЛОР ШАМПОН ПЛАВА 35Г"),  # only the glyph after the quote goes
    ('"ДМБИО НАПИТОК', "ДМБИО НАПИТОК"),
    ("|ЈАХАРА", "АХАРА"),
    ("(ЈАХАРА", "АХАРА"),
    ("ЏЕМ ОД ЈАГОДИ", "ЏЕМ ОД ЈАГОДИ"),  # a real Џ without a quote stays
])
def test_dm_mk_leading_junk(text, expected):
    assert dm_mk._clean(text) == expected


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


def test_parse_hr_num_one_digit_decimal_comma():
    # Lidl anchor prices like "0,9" were stored as 9.00 until 2026-10-01
    assert parse_hr._num("0,5") == 0.5
    assert parse_hr._num("0,9") == 0.9
    assert parse_hr._num("4,015") == 4.015


def test_montenegro_parse_promo_and_plain_rows():
    # Montenegro's API gives integer MKD prices and dd.mm.yyyy promo dates
    # (real rows from ceni.montenegrofoods.mk, 2026-10-22)
    import json
    from datetime import date
    from parsers import montenegro
    blob = json.dumps({"products": [
        {"sifra": "000208", "ime": "КУЛЕН СОЛЕТА РЕФУС", "barkod": "", "cena": 599, "opis": "КУЛЕН СВИНСКИ",
         "dostapnost": True, "edm": "KG", "tezina": 1000, "akciskaCena": 599, "staraCena": 735,
         "akcijaOd": "22.10.2026", "akcijaDo": "05.11.2026", "akcijaVid": "Промотивна цена"},
        {"sifra": "000038", "ime": "ОВЧО СИРЕЊЕ В. ОСОГОВО", "barkod": "5319991393134", "cena": 525,
         "opis": "СИРЕЊЕ ОВЧО", "dostapnost": True, "edm": "KG", "tezina": 1000},
        {"sifra": "1", "ime": "НЕДОСТАПНО", "cena": 10, "dostapnost": False},
    ]}).encode()
    rows, unavailable = montenegro.parse(blob)
    assert unavailable == 1
    promo, plain = rows
    assert (promo["price"], promo["regular_price"], promo["discount_pct"]) == (599.0, 735.0, 18.5)
    assert (promo["promo_start"], promo["promo_end"]) == (date(2026, 10, 22), date(2026, 11, 5))
    assert plain["is_promo"] is False and plain["regular_price"] == 525.0 and plain["promo_start"] is None


# a price of 0 is never a shelf price (2026-10-27: 17,686 rows)
@pytest.mark.parametrize("price, regular, expected", [
    (0, 167.0, 167.0),     # Zito 2026-08-31: КИНДЕР КАРДС 0 / 167
    (0.0, 92.0, 92.0),     # Kipper
    (0, 0, None),          # Dim/Zurmarket "ТОРБА ПИНК СТАФ ГРАТИС"
    (0, None, None),       # Zegin row with no price
    (129.0, 149.0, 129.0), # a real promo stays as it is
    (0.01, None, None),    # Zegin "GRATIS HIPP CASKA (HIPP)" (2026-11-04)
    (0.10, 0.10, None),    # Zito "ВАУЧЕР КОЛА 1000ден."
    (0.43, None, 0.43),    # Montenegro "ЧАШИ ПЛАСТИЧНИ 0.2 Л.", one cup
])
def test_fix_zero_price(price, regular, expected):
    from parse import fix_zero_price
    row = fix_zero_price({"price": price, "regular_price": regular, "is_promo": True, "discount_pct": 10})
    assert (row["price"] if row else None) == expected


@pytest.mark.parametrize("raw, expected", [
    ("AQUA DESTILATA 1ml *HEMIKALII*", 0.02),  # Viola sells it by the ml
    ("URIAGE XEMOSE stik za usni 4gr GRATIS", None),
    ("FREZ.SIV NESESER 2023 (FREZ1)", None),
])
def test_placeholder_price_keeps_unit_doses(raw, expected):
    from parse import fix_zero_price
    price = 0.02 if expected else 0.10
    row = fix_zero_price({"raw_string": raw, "price": price, "regular_price": None})
    assert (row["price"] if row else None) == expected


@pytest.mark.parametrize("amount, minor_unit, expected", [
    ("1511", 0, 1511.0),     # WooCommerce Store API: minor units, MKD has none (Coslovemetics, 2026-12-19)
    ("151100", 2, 1511.0),   # the same shop with cents switched on
    ("0", 0, 0.0),           # empty drafts ("Производ"), skipped by the parser
    ("", 0, None),
    (None, 0, None),
])
def test_woocommerce_store_api_num(amount, minor_unit, expected):
    assert coslovemetics._num(amount, minor_unit) == expected


@pytest.mark.parametrize("text, minor_unit, expected", [
    ("76900", 2, 769.0),  # WooCommerce sends minor units, no separators
    ("6900", 2, 69.0),
    ("769", 0, 769.0),
    ("", 2, None),
    (None, 2, None),
])
def test_reptil_num(text, minor_unit, expected):
    assert reptil._num(text, minor_unit) == expected
