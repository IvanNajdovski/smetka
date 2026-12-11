"""Shared parser for the ceni.zur.mk platform (Zurmarket, Dim/Spar — see
adapters/ceni_zur.py). A blob here is the raw JSON response body:
{"success": true, "data": {"html": "<tr>...</tr>...", "total_pages": N}} —
the rows themselves are a pre-rendered HTML fragment (no <table>/<thead>
wrapper, no header row), not clean JSON fields like parsers/kipper.py gets.
Column order confirmed live 2026-08-29 (10 <td> cells per row, 0-indexed):

    0  Шифра на артикл                        item code (not used — raw_string is the name)
    1  Назив на стока-производ                 -> raw_string
    2  Продажна цена (со ДДВ)                  -> price (the current/effective price)
    3  Единечна цена                           -> unit_price (leading number; same
                                                   chain-provided, don't-fully-trust-the-
                                                   basis caveat as every other chain)
    4  Опис на стока                           -> description — every sampled row across
                                                   both chains and multiple stores/searches
                                                   was literally "/" (a placeholder, not a
                                                   real category); treated as no description
    5  Достапност во продажен објект           -> in_stock ("Да"/"Не")
    6  Редовна цена (со ДДВ)                   -> regular_price
    7  Цена со попуст (со ДДВ)                 a <div class="discount-cell"> repeating the
                                                   same value as column 2 plus "Попуст: X%" —
                                                   only the % is new information, extracted
                                                   via regex
    8  Вид на продажно поттикнување            **not trustworthy as an is_promo flag** —
                                                   confirmed live it reads "Промоција" on
                                                   every single sampled row, including ones
                                                   where the "discount" was negative (price
                                                   HIGHER than regular_price). is_promo is
                                                   computed from price vs regular_price
                                                   instead of trusting this label.
    9  Времетраење на промоција или попуст     "Важи до:<br>DD.MM.YYYY" in every sampled
                                                   row (100+ rows checked, multiple stores/
                                                   searches) — always an end date only, never
                                                   a start; promo_start is always None here,
                                                   not a parsing gap.
"""

import json
import re
from datetime import datetime

from bs4 import BeautifulSoup

_DISCOUNT_RE = re.compile(r"Попуст:\s*(-?[\d.,]+)\s*%")
_UNTIL_RE = re.compile(r"Важи до:\s*<br\s*/?>\s*(\d{2}\.\d{2}\.\d{4})", re.IGNORECASE)
_LEADING_NUM_RE = re.compile(r"^\s*([\d.,]+)")

# Names on this platform were typed with the old Macedonian keyboard/font
# setting (YUSCII), which stores some Cyrillic letters as ASCII punctuation:
# "ОРАН`" = ОРАНЖ, "ШЕ]ЕР"/"ШЕ}ЕР" = ШЕЌЕР, "|УМБИР"/"\УМБИР" = ЃУМБИР,
# "КОЛА£И" = КОЛАЧИ (seen as "£" here, "^"/"~" in the code page). "?" and
# "!" stand where a separator or a mark like ® was ("НЕСКАФЕ? КЛАСИК",
# "ЛЕОНА!! СПОРТ") and become a space.
_MKSCII = str.maketrans({
    "@": "Ж", "`": "Ж", "[": "Ш", "{": "Ш", "\\": "Ѓ", "|": "Ѓ",
    "]": "Ќ", "}": "Ќ", "^": "Ч", "~": "Ч", "£": "Ч",
})
_JUNK_RE = re.compile(r"[?!]+")


def clean_name(name: str) -> str:
    return " ".join(_JUNK_RE.sub(" ", name.translate(_MKSCII)).split())


def _num(text: str) -> float | None:
    # comma is a thousands separator on this platform, not a decimal comma
    # — confirmed live ("2,900.00" is a real unit price, a 3g superglue
    # tube's per-100g equivalent, not "2.900.00"/2900.0 mis-parsed from a
    # Macedonian-style comma-decimal the way every OTHER chain in this repo
    # formats numbers). Strip commas outright rather than converting them
    # to decimal points.
    text = text.strip()
    if not text:
        return None
    m = _LEADING_NUM_RE.match(text.replace(",", ""))
    return float(m.group(1)) if m else None


def parse(blob: bytes) -> tuple[list[dict], int]:
    """Returns (rows, unavailable_count) — see parsers/vero.py's parse()
    docstring for what this reports and why. Unlike column 8 (Вид на
    продажно поттикнување), this platform's availability column (5) isn't
    flagged as unreliable elsewhere in this file, so trusted as-is."""
    payload = json.loads(blob)
    # A page can come back as an error reply ({"success": false, "data":
    # "<message>"}, or a bare string) instead of the rows; Zurmarket's
    # 2026-12-11 run failed the whole chain-day on one. Skip that page.
    data = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(data, dict):
        print(f"ceni_zur: page without rows skipped: {blob[:200]!r}")
        return [], 0
    html = data.get("html", "")
    if not html:
        return [], 0

    # no <table> wrapper in the fragment itself — BeautifulSoup still finds
    # the <tr>/<td> tags fine without one, same as parsing any HTML snippet
    soup = BeautifulSoup(html, "lxml")

    rows = []
    unavailable = 0
    for tr in soup.find_all("tr"):
        tds = tr.find_all("td")
        if len(tds) < 10:
            continue  # malformed/partial row — skip rather than guess

        name = clean_name(tds[1].get_text(strip=True))
        price = _num(tds[2].get_text())
        if not name or price is None:
            continue  # can't record a price observation without these
        if tds[5].get_text(strip=True) != "Да":
            unavailable += 1
            continue

        description = tds[4].get_text(strip=True)
        if description == "/":
            description = None

        regular_price = _num(tds[6].get_text())
        discount_match = _DISCOUNT_RE.search(tds[7].get_text())
        until_match = _UNTIL_RE.search(str(tds[9]))
        promo_end = (
            datetime.strptime(until_match.group(1), "%d.%m.%Y").date()
            if until_match
            else None
        )

        rows.append(
            {
                "raw_string": name,
                "price": price,
                "unit_price": _num(tds[3].get_text()),
                "description": description or None,
                # see module docstring — the "Вид на продажно поттикнување"
                # label itself isn't trustworthy, derive it from the prices
                "is_promo": regular_price is not None and price < regular_price,
                "regular_price": regular_price,
                "discount_pct": float(discount_match.group(1)) if discount_match else None,
                "promo_start": None,  # never present on this platform — see docstring
                "promo_end": promo_end,
                "in_stock": True,  # already filtered to available items above
            }
        )
    return rows, unavailable
