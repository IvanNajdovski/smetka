"""parsers/atanasovski.py against a real copy of Месара Атанасовски's
company-wide price list (tests/fixtures/atanasovski_cenovnik.pdf, the
23/09/2026 09:10 update, supplied by the user 2026-10-04)."""

from datetime import date
from pathlib import Path

import httpx
import pytest

from adapters import atanasovski as adapter
from parsers import atanasovski

FIXTURE = Path(__file__).parent / "fixtures" / "atanasovski_cenovnik.pdf"


@pytest.fixture(scope="module")
def parsed():
    return atanasovski.parse(FIXTURE.read_bytes())


@pytest.fixture(scope="module")
def by_name(parsed):
    rows, _ = parsed
    return {r["raw_string"]: r for r in rows}


def test_row_count(parsed):
    rows, unavailable = parsed
    # 208 data rows; code 351 has a price but no name and is skipped
    assert len(rows) == 207
    assert unavailable == 0


def test_comma_is_thousands_separator(by_name):
    assert by_name["JUNEШKI BIFTEK"]["price"] == 1300.0


def test_yuscii_stand_ins_take_the_word_case(by_name):
    assert "UШTIPCI" in by_name                     # U{TIPCI: lowercase stand-in in an ALL-CAPS word
    assert "RIBA OSLIЌ 800GR METRO" in by_name      # ]
    assert "ЌUMUR ZA SKARA 2/1" in by_name          # } at the start of a word
    assert "Pileшka шunka 400gr" in by_name         # [ and { in mixed-case words
    assert "Kravjo sirenje kanчe 1/1" in by_name    # ^ in a lowercase word


def test_letter_stand_ins_are_left_for_later_cyrillization(by_name):
    # W/Q/X are also real Latin letters, so the parser doesn't guess
    assert "OVЧO SIREWE-vak smojm" in by_name
    assert "S MEDAQONI" in by_name


def test_blank_availability_counts_as_in_stock(by_name):
    # appended rows with only code/name/price/unit filled in
    row = by_name["Dimen Vrat ind"]
    assert row["in_stock"] is True
    assert row["price"] == 469.0
    assert row["regular_price"] is None


def test_regular_row_shape(by_name):
    assert by_name["S POLUTKA DRANA SO GLAVA"] == {
        "raw_string": "S POLUTKA DRANA SO GLAVA",
        "price": 200.0,
        "unit_price": 200.0,
        "description": None,
        "is_promo": False,
        "regular_price": 200.0,
        "discount_pct": None,
        "promo_start": None,
        "promo_end": None,
        "in_stock": True,
    }


@pytest.mark.parametrize("text, expected", [
    ("01/10/2026 до 15/10/2026", (date(2026, 10, 1), date(2026, 10, 15))),
    ("01.10.2026 до 15.10.2026", (date(2026, 10, 1), date(2026, 10, 15))),
    ("", (None, None)),
])
def test_split_period(text, expected):
    assert atanasovski._split_period(text) == expected


def test_non_pdf_blob_is_skipped_not_crashed():
    # Google's sign-in page, when the sheet isn't shared publicly
    assert atanasovski.parse(b"<!doctype html><html>Sign in</html>") == ([], 0)


# the real "Ценовник" button from atanasovski.com.mk's homepage (pasted by
# the user 2026-10-04)
BUTTON_HTML = """
<a class="elementor-button elementor-button-link elementor-size-sm" href="https://docs.google.com/spreadsheets/d/1f-RHXYmF5IYiM31NbU5MBqGkHwwrgCv0DVcRa6NHxCw/edit?gid=1398233423#gid=1398233423" target="_blank" rel="noopener">
  <span class="elementor-button-content-wrapper">
    <span class="elementor-button-text">Ценовник</span>
  </span>
</a>
"""


# a homepage menu link to the WordPress page /ценовник/ — four of these come
# before the sheet button on the live site (confirmed 2026-10-06)
MENU_LINK = '<a href="https://atanasovski.com.mk/%d1%86%d0%b5%d0%bd%d0%be%d0%b2%d0%bd%d0%b8%d0%ba/">ЦЕНОВНИК</a>'
SHEET_EXPORT = (
    "https://docs.google.com/spreadsheets/d/1f-RHXYmF5IYiM31NbU5MBqGkHwwrgCv0DVcRa6NHxCw"
    "/export?format=pdf&gid=1398233423"
)


def _client(html: str) -> httpx.Client:
    return httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(200, text=html)))


def _site(homepage: str, cenovnik_page: str | None) -> httpx.Client:
    """Serve the homepage at / and the /ценовник/ page (404 when None)."""

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/":
            return httpx.Response(200, text=homepage)
        if cenovnik_page is None:
            return httpx.Response(404)
        return httpx.Response(200, text=cenovnik_page)

    return httpx.Client(transport=httpx.MockTransport(handler), base_url="https://atanasovski.com.mk")


def test_discover_prefers_the_sheet_over_earlier_menu_links():
    homepage = MENU_LINK * 4 + BUTTON_HTML
    assert adapter.discover(_site(homepage, None)) == [("store=company", SHEET_EXPORT)]


def test_discover_finds_the_sheet_on_the_cenovnik_page():
    cenovnik_page = BUTTON_HTML.replace(">Ценовник<", ">КОН ЦЕНОВНИКОТ!<")
    assert adapter.discover(_site(MENU_LINK * 4, cenovnik_page)) == [("store=company", SHEET_EXPORT)]


def test_discover_never_archives_a_listing_page():
    with pytest.raises(RuntimeError, match="no price-list link"):
        adapter.discover(_site(MENU_LINK * 4, MENU_LINK))


def test_discover_falls_back_to_a_hosted_price_list_file():
    pdf_link = '<a href="/wp-content/uploads/Kompanija_Atanasovski_Cenovnik.pdf">Ценовник</a>'
    assert adapter.discover(_site(MENU_LINK + pdf_link, None)) == [
        ("store=company", "https://atanasovski.com.mk/wp-content/uploads/Kompanija_Atanasovski_Cenovnik.pdf")
    ]


def test_discover_turns_the_sheet_link_into_its_pdf_export():
    assert adapter.discover(_client(f"<a href='/kontakt'>Контакт</a>{BUTTON_HTML}")) == [(
        "store=company",
        "https://docs.google.com/spreadsheets/d/1f-RHXYmF5IYiM31NbU5MBqGkHwwrgCv0DVcRa6NHxCw"
        "/export?format=pdf&gid=1398233423",
    )]


@pytest.mark.parametrize("href, expected", [
    ("https://docs.google.com/spreadsheets/d/abc_-1/edit#gid=42",
     "https://docs.google.com/spreadsheets/d/abc_-1/export?format=pdf&gid=42"),
    ("https://docs.google.com/spreadsheets/d/abc/edit",
     "https://docs.google.com/spreadsheets/d/abc/export?format=pdf&gid=0"),
    ("https://atanasovski.com.mk/Kompanija_Atanasovski_Cenovnik.pdf",
     "https://atanasovski.com.mk/Kompanija_Atanasovski_Cenovnik.pdf"),
])
def test_export_url(href, expected):
    assert adapter._export_url(href) == expected


def test_discover_fails_loudly_without_the_button():
    with pytest.raises(RuntimeError, match="no price-list link"):
        adapter.discover(_client("<a href='/kontakt'>Контакт</a>"))
