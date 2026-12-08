"""parsers/dm_text.py: exact dm.mk names from the Publitas page text.
Lines are cut from real 2026-11-08 pages (spreads.json `text`, one cell a line)."""

import json

from parsers import dm_text

HAIR = "\n".join([
    "ОПИС", "КОСА", "КОСА", "КОСА", "КОСА", "КОСА", "",
    "ШИФРА", "162981", "162981", "162962", "148017", "148017",
    "НАЗИВ НА ПРОИЗВОД",
    "АВАНТИ ШНОЛА ЗЛАТНА", "АВАНТИ ШНОЛА ЗЛАТНА",
    "АВАНТИ ШНОЛИ 2 ПАРЧИЊА",
    # a name wrapped onto a second line
    "ДЕНКМИТ АВТОМАТСКИ ОСВЕЖУВАЧ НА ПРОСТОРИИ ВАНИЛА И ОРХИДЕЈА", "250МЛ",
    "ДЕНКМИТ АВТОМАТСКИ ОСВЕЖУВАЧ НА ПРОСТОРИИ ВАНИЛА И ОРХИДЕЈА", "250МЛ",
    "ТЕКОВНА ПРОДАЖНА ЕДИНЕЧНА ЦЕНА", "100МЛ/100Г/1 ПАРЧЕ",
    "145 ден.", "145.00 ден.", "145 ден.", "145.00 ден.", "145 ден.", "72.50 ден.", "1,112.50 ден.",
    "ДОСТАПНОСТ", "во сите dm дрогерии", "dm ГТЦ,dm City Mall, dm во Куманово, dm Nabizi Retail",
    "стоковна куќа Марди во Битола",
    "РЕДОВНА ПРОДАЖНА ЦЕНА Цена со попуст", "185 ден. 129 ден. Попуст: 30 %",
    "излегува од асортиман", "до трошење на залихи",
])


def test_skus_and_names_line_up():
    page = dm_text.PageText(HAIR)
    assert page.skus == ["162981", "162981", "162962", "148017", "148017"]
    assert page.by_sku == {
        "162981": "АВАНТИ ШНОЛА ЗЛАТНА",
        "162962": "АВАНТИ ШНОЛИ 2 ПАРЧИЊА",
        "148017": "ДЕНКМИТ АВТОМАТСКИ ОСВЕЖУВАЧ НА ПРОСТОРИИ ВАНИЛА И ОРХИДЕЈА 250МЛ",
    }
    # selling prices only: whole denars, a promo line's too; never a unit price
    assert page.prices == {145.0, 185.0, 129.0}


def test_line_kinds():
    k = dm_text._kind
    assert k("ГЛЕЈД ОСВЕЖУВАЧ СПРЕЈ 269МЛ555 ден.", "КОСА") == "name"
    assert dm_text._fix_name("ГЛЕЈД ОСВЕЖУВАЧ СПРЕЈ 269МЛ555 ден.") == "ГЛЕЈД ОСВЕЖУВАЧ СПРЕЈ 269МЛ"
    # a Latin look-alike inside a Cyrillic word is a name, made Cyrillic
    assert k("БАЛЕА СЕРУМ ЗА РАСТ И ЗАЈAНУВАЊЕ КОСА 150МЛ", "КОСА") == "name"
    assert dm_text._fix_name("ЗАЈAНУВАЊЕ") == "ЗАЈАНУВАЊЕ"
    assert k("САНДЕНС ДУКС XXL", "КОСА") == "name"
    assert k("Park, dm Mega Soping Park Gevgelija", "КОСА") == "other"
    assert k("ЕДИНЕЧНА ЦЕНА 100МЛ/100Г/1", "КОСА") == "head"
    assert k("- ден.", "КОСА") == "price"


def test_no_map_when_a_pair_disagrees():
    text = "\n".join(["111111", "111111", "222222", "222222", "АА ББ", "ВВ ГГ", "ДД ЃЃ", "ЕЕ ЖЖ"])
    page = dm_text.PageText(text)
    assert page.by_sku == {} and page.names == ["АА ББ", "ВВ ГГ", "ДД ЃЃ", "ЕЕ ЖЖ"]


def test_page_texts_reads_every_part():
    part1 = json.dumps([{"pages": [{"number": 1, "text": "a"}]}, {"pages": [{"number": 2, "text": "b"}]}]).encode()
    part2 = json.dumps([{"pages": [{"number": 81, "text": "c"}]}]).encode()
    assert dm_text.page_texts([part1, part2]) == {1: "a", 2: "b", 81: "c"}


def test_correct_rows():
    page = dm_text.PageText(HAIR)
    rows = [
        # the SKU's exact name; OCR cut it short
        {"raw_string": "АВАНТИ ШНОЛА", "chain_sku": "162981"},
        # no SKU read: the closest name line, and its SKU
        {"raw_string": "ДЕНКМИТ АВТОМАТСКИ ОСВЕЖУВАЧ НА ПРОСТОРИИ ВАНИЛА И ОРХИДЕЈА 25ОМл", "chain_sku": None},
        # a misread SKU that names another product keeps its reading
        {"raw_string": "НЕШТО СОСЕМА ДРУГО 50МЛ", "chain_sku": "162962"},
    ]
    out, how = dm_text.correct_rows(rows, page)
    assert [r["raw_string"] for r in out] == [
        "АВАНТИ ШНОЛА ЗЛАТНА", "ДЕНКМИТ АВТОМАТСКИ ОСВЕЖУВАЧ НА ПРОСТОРИИ ВАНИЛА И ОРХИДЕЈА 250МЛ",
        "НЕШТО СОСЕМА ДРУГО 50МЛ"]
    assert out[1]["chain_sku"] == "148017"
    assert how["sku"] == 1 and how["text"] == 1 and how["ocr"] == 1


def test_two_readings_of_one_product_collapse():
    page = dm_text.PageText(HAIR)
    rows = [{"raw_string": "АВАНТИ ШНОЛИ 2 ПАРЧИЊА", "chain_sku": "162962"},
            {"raw_string": "АВАНТИ ШНОЛИ 2 ПАРЧИЊ", "chain_sku": None}]
    out, how = dm_text.correct_rows(rows, page)
    assert len(out) == 1 and out[0]["chain_sku"] == "162962" and how["same_product_dropped"] == 1


def test_parse_with_context_skips_unprinted_prices(monkeypatch):
    from parsers import dm_mk
    rows = [{"raw_string": "АВАНТИ ШНОЛА", "chain_sku": "162981", "price": 145.0},
            # real misread: "16" for a 145 ден. item; 16 is printed nowhere on the page
            {"raw_string": "АВАНТИ ШНОЛИ 2 ПАРЧИЊА", "chain_sku": "162962", "price": 16.0}]
    monkeypatch.setattr(dm_mk, "parse", lambda blob, printed=None: ([dict(r) for r in rows], 0))
    part = json.dumps([{"pages": [{"number": 3, "text": HAIR}]}]).encode()
    load = lambda label: part if label == "text&category=k&part=1" else None
    out, _ = dm_mk.parse_with_context(b"", "store=national&category=k&page=3", load)
    assert [(r["raw_string"], r["price"]) for r in out] == [("АВАНТИ ШНОЛА ЗЛАТНА", 145.0)]
    # a day archived before the text files keeps plain OCR
    out, _ = dm_mk.parse_with_context(b"", "store=national&category=k&page=3", lambda label: None)
    assert len(out) == 2


# a household page as dm printed it on 2026-12-08: SKUs, names, then each
# row's current price followed by its unit price
ARIEL = "\n".join([
    "ОПИС", "ДОМАЌИНСТВО", "ДОМАЌИНСТВО", "ДОМАЌИНСТВО",
    "ШИФРА", "159847", "163163", "163164",
    "НАЗИВ НА ПРОИЗВОД",
    "АРИЕЛ КАПСУЛИ МАУНТАИН СПРИНК 15 ПАРЧИЊА", "АРИЕЛ ПРАШОК КОЛОР 2.6КГ", "АРИЕЛ ПРАШОК СПРИНГ 2.6КГ",
    "ТЕКОВНА", "ПРОДАЖНА ЕДИНЕЧНА ЦЕНА", "ЦЕНА", "100МЛ/100Г/1 ПАРЧЕ",
    "479 ден.", "31.93 ден. во сите dm дрогерии",
    "915 ден.", "35.19 ден. во сите dm дрогерии",
    "915 ден.", "35.19 ден. во сите dm дрогерии",
    # another row's unit price that happens to read like OCR's misread "9"
    "9.00 ден. во сите dm дрогерии",
])


def test_price_by_sku_lines_up_by_position():
    page = dm_text.PageText(ARIEL)
    assert page.price_by_sku == {"159847": (479.0, 31.93), "163163": (915.0, 35.19), "163164": (915.0, 35.19)}
    assert 9.0 not in page.prices


def test_no_price_by_sku_when_the_counts_differ():
    # HAIR has 5 SKU lines and 3 current-price cells
    assert dm_text.PageText(HAIR).price_by_sku == {}


def test_parse_with_context_takes_the_text_price_over_a_misread(monkeypatch):
    from parsers import dm_mk
    rows = [{"raw_string": "АРИЕЛ ПРАШОК КОЛОР 2 6кГ", "chain_sku": "163163", "price": 9.0,
             "regular_price": 9.0, "unit_price": 3519.0},
            {"raw_string": "АРИЕЛ ПРАШОК СПРИНГ 2.6КГ", "chain_sku": "163164", "price": 915.0,
             "regular_price": 915.0, "unit_price": 35.19}]
    monkeypatch.setattr(dm_mk, "parse", lambda blob, printed=None: ([dict(r) for r in rows], 0))
    part = json.dumps([{"pages": [{"number": 2, "text": ARIEL}]}]).encode()
    load = lambda label: part if label == "text&category=d&part=1" else None
    out, _ = dm_mk.parse_with_context(b"", "store=national&category=d&page=2", load, {})
    assert [(r["chain_sku"], r["price"], r["regular_price"], r["unit_price"]) for r in out] == [
        ("163163", 915.0, 915.0, 35.19), ("163164", 915.0, 915.0, 35.19)]
