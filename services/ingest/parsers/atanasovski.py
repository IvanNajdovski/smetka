"""Месара Атанасовски (butcher shop): parses the company-wide price list,
a 2-page Google Sheets PDF export ("Kompanija_Atanasovski_Cenovnik.pdf"),
via pdfplumber table extraction — same technique as parsers/kam.py and
parsers/zegin.py. Built 2026-10-04 against a real copy of the PDF the user
supplied (23/09/2026 09:10 update), now at
tests/fixtures/atanasovski_cenovnik.pdf: 208 data rows, 207 parsed.

pdfplumber reads one 11-column table per page. Every column is used by index
(the header cells come out garbled — overlapping header text gets merged into
strings like "Назив на стока-произвПодр ода"):
    0 article code, 1 name, 2 price, 3 unit label ("kg=" / "kom=" / "kgr"),
    4 unit_price, 5 description, 6 in_stock, 7 regular_price,
    8 discounted price / discount %, 9 promo type, 10 promo period

Real format quirks confirmed against that PDF:
- **Names are Macedonian typed on a Latin keyboard, with YUSCII stand-ins**
  only for the letters Latin lacks ("U{TIPCI" = "УШТИПЦИ", "ME[ANO",
  "OSLI]", "}UMUR") — the same Latin-layout encoding Spar's feed uses (see
  parsers/spar.py). Only the punctuation stand-ins are decoded here: they
  never mean anything else in a product name. Letter stand-ins (W = њ,
  Q = љ, X = џ: "SIREWE", "MEDAQONI", "XIGER") are left as typed, because
  they're also real Latin letters (brands, "XL"). Full Latin -> Cyrillic
  conversion happens later on silver names, the way
  cyrillize_spar_names.py does it for Spar. `}` and `]` both appear here
  ("}UMUR", "OSLI]"). Spar's table never needed them. The lowercase
  stand-ins also turn up inside ALL-CAPS words ("JUNE{KI"), so a decoded
  letter takes the case of the word it's in.
- Comma is a **thousands** separator ("1,300.00 ден"), like
  parsers/ceni_zur.py — not the decimal comma most chains here use.
  Currency suffix is "ден" or "den", and one real price is a bare "220".
- Column 5 (description) just repeats the name when it's filled at all, so
  it isn't passed through. Repeating the name would only add noise to
  categorize.py.
- Availability is "ДА", sometimes "da", and is **blank on 26 rows** (rows
  that look added later, with only code/name/price/unit filled in). A blank
  cell isn't a "НЕ", so those rows count as in stock. Only an explicit "НЕ"
  or "ne" counts as unavailable.
- One real row (code 351) has a price but no name — skipped, since
  raw_string is the matching key.
- No promotions in the sample PDF (columns 8-10 empty on every row). The
  promo handling below follows the legally mandated column layout every MK
  chain here shares, but hasn't seen real Atanasovski promo data yet.
  Re-check it against the first archived blob that has a promo.
"""

import io
import re
from datetime import date, datetime

import pdfplumber

from parsers.spar import _YUSCII_TABLE as _SPAR_YUSCII_TABLE

# Spar's confirmed table (@ [ { ^ ~ `) plus the two Ќ/ќ stand-ins seen here
_YUSCII_TABLE = {**_SPAR_YUSCII_TABLE, ord("]"): "Ќ", ord("}"): "ќ"}

_NUM_RE = re.compile(r"\d+(?:\.\d+)?")
_DISCOUNT_RE = re.compile(r"([\d.]+)\s*%")
_DATE_RE = re.compile(r"\d{1,2}[./]\d{1,2}[./]\d{4}")
_UNAVAILABLE = {"НЕ", "NE"}
# a "word" for case purposes: letters plus the stand-in characters
_WORD_RE = re.compile(r"[A-Za-zА-Яа-яЃѓЌќЉљЊњЏџЅѕЈј@`\[{^~\]}]+")


def _num(text) -> float | None:
    if not text:
        return None
    m = _NUM_RE.search(str(text).replace(",", ""))
    return float(m.group()) if m else None


def _clean(text) -> str:
    return re.sub(r"\s+", " ", (text or "")).strip()


def _decode_name(raw: str) -> str:
    # the source ignores the stand-ins' own case ("JUNE{KI", "Pile[ka",
    # "kan^e"), so each decoded letter takes the case of the nearest real
    # letter before it in the word (after it, at the start of a word)
    return _WORD_RE.sub(_decode_word, _clean(raw))


def _decode_word(match: re.Match) -> str:
    word = match.group()
    out = []
    for i, ch in enumerate(word):
        decoded = ch.translate(_YUSCII_TABLE)
        if decoded == ch:
            out.append(ch)
            continue
        before = [c for c in word[:i] if c.isalpha()]
        after = [c for c in word[i + 1 :] if c.isalpha()]
        ref = before[-1] if before else (after[0] if after else None)
        out.append(decoded.upper() if ref is None or ref.isupper() else decoded.lower())
    return "".join(out)


def _parse_date(text: str) -> date | None:
    try:
        return datetime.strptime(text.replace(".", "/"), "%d/%m/%Y").date()
    except ValueError:
        return None


def _split_period(text) -> tuple[date | None, date | None]:
    found = _DATE_RE.findall(_clean(text))
    if len(found) != 2:
        return None, None
    return _parse_date(found[0]), _parse_date(found[1])


def parse(pdf_bytes: bytes) -> tuple[list[dict], int]:
    """Returns (rows, unavailable_count) — see parsers/vero.py's parse()
    docstring for what this reports and why."""
    rows = []
    unavailable = 0
    if not pdf_bytes.startswith(b"%PDF"):
        # the Google Sheets export answers with a sign-in page when the sheet
        # isn't shared publicly — see adapters/atanasovski.py
        print("atanasovski: archived blob is not a PDF (sheet not public?), skipped")
        return rows, unavailable
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                for row in table:
                    if len(row) < 11 or not _clean(row[0]).isdigit():
                        continue  # the "last updated" row and the 2-row header
                    name = _decode_name(row[1])
                    price = _num(row[2])
                    if not name or price is None:
                        continue  # can't record a price observation without these
                    if _clean(row[6]).upper() in _UNAVAILABLE:
                        unavailable += 1
                        continue
                    regular_price = _num(row[7])
                    discount_match = _DISCOUNT_RE.search(_clean(row[8]).replace(",", ""))
                    promo_price = None if discount_match else _num(row[8])
                    promo_start, promo_end = _split_period(row[10])
                    rows.append(
                        {
                            "raw_string": name,
                            "price": price,
                            "unit_price": _num(row[4]),
                            "description": None,
                            "is_promo": bool(_clean(row[9]))
                            or discount_match is not None
                            or (promo_price is not None and regular_price is not None and promo_price < regular_price),
                            "regular_price": regular_price,
                            "discount_pct": float(discount_match.group(1)) if discount_match else None,
                            "promo_start": promo_start,
                            "promo_end": promo_end,
                            "in_stock": True,  # explicit "НЕ" rows already filtered out above
                        }
                    )
    return rows, unavailable
