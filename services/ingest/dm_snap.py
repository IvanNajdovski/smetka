#!/usr/bin/env python3
"""
Link new dm.mk readings to the silver row of a listing we already know,
without a model call (2026-11-08).

dm's price list is a flyer image read by OCR, and the same product reads
differently from one flyer revision to the next ("РАЈСАП ЧИПС" / "РАЈС АП
ЧИПС"). Each misreading is a listing of its own, so most dm listings waiting
for silver are products we already have (on 2026-11-08, 6,506 readings, all
first seen 11-02). Two ways to recognise one, strictest first:

  1. SKU: dm's own article number, read twice by the parser and kept only
     when both reads agree (parsers/dm_mk.py). A reading whose SKU belongs
     to exactly one known silver row, and whose name still resembles that
     row's listing (a misread SKU must not move a price), joins it.
  2. Text: after dropping the category label that leaks into the name
     ("НЕГА НА ТЕЛО Заиоб--\" |БАЛЕА ...") the reading is at least
     MIN_RATIO alike to one known listing, clearly ahead of the next best,
     with exactly the same numbers (sizes, shade codes, fat %), and the
     same price, or at least SAME_TEXT_RATIO alike when the price differs
     (promotions).

A link only sets raw_products.silver_product_id; the price store keeps it on
every later parse. Each run logs its links to data/logs/dm_snap_<stamp>.json.

    uv run dm_snap.py                     # dry run over listings seen in the last 7 days
    uv run dm_snap.py --since 2026-11-01 --apply
"""

import argparse
import json
import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from rapidfuzz import fuzz, process

import db

LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"
MIN_RATIO = 90          # text alike, out of 100
SAME_TEXT_RATIO = 96    # alike enough to ignore a price difference
MIN_LEAD = 3            # points ahead of the second-best listing
SKU_NAME_RATIO = 60     # a SKU match must still look like the same product

# dm's category column leaks into the name, with OCR junk up to a "|"
_CATEGORY = re.compile(
    r"^(?:НЕГА\s*НА\s*ТЕЛО|НЕГА\s*НА\s*ЛИЦЕ|НЕГАНА\s*НА\s*ЛИЦЕ|ЗДРАВЈЕ|БЕБЕ\s*И\s*ДЕЦА|БЕБЕИ\s*ДЕЦА|ДОМАЌИНСТВО"
    r"|КОСА|ДЕКОРАТИВА|СЕЗОНСКИ\s*ПРОИЗВОДИ|ХРАНА|МАЖИ|ПАРФЕМИ)\b", re.IGNORECASE)
_NUMBER = re.compile(r"\d+(?:[.,]\d+)?")


def clean(text: str) -> str:
    """The product part of a reading, upper-case, punctuation as spaces."""
    t = text.strip(' "-|')
    if _CATEGORY.match(t):
        rest = _CATEGORY.sub("", t, count=1)
        if "|" in rest[:25]:
            rest = rest[rest[:25].rindex("|") + 1:]
        t = rest
    t = re.sub(r"^[^\wЀ-ӿ]+", "", t)
    return re.sub(r"[^\w]+", " ", t.upper()).strip()


def numbers(text: str) -> list[str]:
    return sorted(n.replace(",", ".") for n in _NUMBER.findall(text))


def is_fragment(text: str) -> bool:
    """No real word in it ("17", "1 ПАРЧЕ 30" still has one; "- 1" not)."""
    return len(text) < 8 or not re.search(r"[A-ZА-ШЀ-Џ]{3}", text)


WORD_RATIO = 80         # each word must have a close counterpart on the other side


def words_agree(a: str, b: str) -> bool:
    """Every real word (3+ letters) of each side has a close counterpart in
    the other, spaces ignored: OCR glues and splits words ("ДМБИОЧАЈ" /
    "ДМ БИО ЧАЈ"), but a flavour or form that differs ("ОВЕС" / "МАНГО",
    "СПРЕЈ" / "РОЛ ОН", "ЈАГЛЕН" missing) means a different product."""
    for x, y in ((a, b), (b, a)):
        target = y.replace(" ", "")
        for w in x.split():
            if len(w) >= 3 and not w.isdigit() and fuzz.partial_ratio(w, target) < WORD_RATIO:
                return False
    return True


def text_match(reading: str, price, known: list[str], known_prices: list) -> tuple[int | None, int]:
    """(index into known, score) when the text rule holds, else (None, score)."""
    if is_fragment(reading):
        return None, 0
    best = process.extract(reading, known, scorer=fuzz.ratio, limit=2)
    if not best:
        return None, 0
    _, score, i = best[0]
    second = best[1][1] if len(best) > 1 else 0
    if (score < MIN_RATIO or score - second < MIN_LEAD or numbers(reading) != numbers(known[i])
            or not words_agree(reading, known[i])):
        return None, round(score)
    kp = known_prices[i]
    same_price = price is not None and kp is not None and abs(float(price) - float(kp)) < 0.01
    return (i, round(score)) if same_price or score >= SAME_TEXT_RATIO else (None, round(score))


def find_links(conn, since: date) -> list[dict]:
    rows = conn.execute(
        """select r.id::text, r.raw_string, r.chain_sku, r.silver_product_id::text,
                  (select p.price from prices p where p.raw_product_id = r.id order by p.id desc limit 1)
           from raw_products r join chains c on c.id = r.chain_id
           where c.slug = 'dm_mk'""").fetchall()
    known = [r for r in rows if r[3]]
    pending = [r for r in rows if not r[3] and r[1]]
    by_sku: dict[str, set[str]] = defaultdict(set)
    sku_names: dict[str, list[str]] = defaultdict(list)
    for _id, raw, sku, sid, _p in known:
        if sku:
            by_sku[sku].add(sid)
            sku_names[sku].append(clean(raw))
    known_text = [clean(r[1]) for r in known]
    known_price = [r[4] for r in known]
    seen = {r[0] for r in conn.execute(
        """select r.id::text from raw_products r join chains c on c.id = r.chain_id
           where c.slug = 'dm_mk' and r.silver_product_id is null and r.last_seen >= %s""", (since,))}

    links = []
    for rid, raw, sku, _sid, price in pending:
        if rid not in seen:
            continue
        text = clean(raw)
        if sku and len(by_sku.get(sku, ())) == 1 and max(
                (fuzz.token_set_ratio(text, n) for n in sku_names[sku]), default=0) >= SKU_NAME_RATIO:
            links.append({"raw_product_id": rid, "raw": raw, "silver_product_id": next(iter(by_sku[sku])),
                          "how": "sku", "sku": sku})
            continue
        i, score = text_match(text, price, known_text, known_price)
        if i is not None:
            links.append({"raw_product_id": rid, "raw": raw, "silver_product_id": known[i][3], "how": "text",
                          "score": score, "known": known[i][1]})
    return links


def run(since: date, apply: bool) -> list[dict]:
    with db.connect() as conn:
        links = find_links(conn, since)
        if apply and links:
            with conn.cursor() as cur:
                cur.executemany("update raw_products set silver_product_id = %s where id = %s and silver_product_id is null",
                                [(l["silver_product_id"], l["raw_product_id"]) for l in links])
            conn.commit()
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    (LOG_DIR / f"dm_snap_{'applied' if apply else 'plan'}_{stamp}.json").write_text(
        json.dumps(links, ensure_ascii=False, indent=1, default=str))
    return links


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--since", type=date.fromisoformat, default=date.today() - timedelta(days=7))
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    links = run(args.since, args.apply)
    by_how = defaultdict(int)
    for l in links:
        by_how[l["how"]] += 1
    print(f"{len(links)} dm reading(s) linked to known silver rows {dict(by_how)}"
          + ("" if args.apply else " (dry run)"))
    for l in links[:15]:
        print(f"  {l['how']:4} {l['raw'][:50]:50} -> {l.get('known', l.get('sku', ''))[:50]}")


if __name__ == "__main__":
    main()
