#!/usr/bin/env python3
"""
Applies reviewed manufacturer proposals from find_brand_manufacturers.py:
creates the `manufacturers` rows and sets `brands.manufacturer_id`.

Only proposals with a manufacturer are considered; by default only
confidence "high", after applying the hand review in DECISIONS below. `--review "skip B3,B17; add B40"` takes the line the
review page copies (codes resolved through the page's index file): skip =
unticked high proposals, add = ticked medium ones. `--include-medium` takes
every medium one; `--skip-brands` / `--skip-manufacturers` take files of
brand ids / manufacturer names to leave out. Company names are matched case-, accent- and
punctuation-insensitively against each other and against existing
manufacturers (name and name_en), so "Nestle"/"Nestlé" or "L'Oreal"/
"L'Oréal" become one row. Brands that already have a manufacturer are left
alone. Dry run by default; --apply commits in one transaction.

Run:
    uv run apply_brand_manufacturers.py                 # dry run, prints a summary
    uv run apply_brand_manufacturers.py --apply --skip-brands skip.txt
"""

import argparse
import json
import re
import unicodedata
from pathlib import Path

import db
from brand_logos import cyrillic_to_latin
from find_brand_manufacturers import LOG_DIR, PROPOSALS

REVIEW_INDEX = LOG_DIR / "brand_manufacturer_review_index.json"
# hand-made after reading the proposals: spelling variants of one company ->
# the name to keep ("Storck" -> "August Storck"); genuinely different
# companies with similar names (Monin/Monini) are deliberately not listed
MERGES = LOG_DIR / "brand_manufacturer_merges.json"
# a hand review of every proposal (web-searched where unsure), 2026-09-27:
# one line per brand {"brand", "set": maker or null, "country", "why"};
# "set" overrides the model's answer (null = no maker), last line wins
DECISIONS = LOG_DIR / "brand_manufacturer_review_decisions.jsonl"


def norm(name: str) -> str:
    # transliterate first: without it a Cyrillic name normalizes to "" and
    # every Cyrillic-named maker would collapse into one row
    s = unicodedata.normalize("NFKD", cyrillic_to_latin(name)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "", s)


def load_lines(path: str | None) -> set[str]:
    return {l.strip() for l in Path(path).read_text().splitlines() if l.strip()} if path else set()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--include-medium", action="store_true")
    ap.add_argument("--skip-brands", help="file of brand ids not to link")
    ap.add_argument("--skip-manufacturers", help="file of manufacturer names not to create/link")
    ap.add_argument("--review", help='the review page\'s line: "skip B3,B17; add B40"')
    args = ap.parse_args()
    skip_brands = load_lines(args.skip_brands)
    add_brands: set[str] = set()
    if args.review:
        index = json.loads(REVIEW_INDEX.read_text())
        for part, target in (("skip", skip_brands), ("add", add_brands)):
            m = re.search(part + r"\s+([^;]*)", args.review)
            codes = [c.strip() for c in (m.group(1) if m else "").split(",") if c.strip() and c.strip() != "none"]
            target.update(index[c] for c in codes)
    skip_makers = {norm(n) for n in load_lines(args.skip_manufacturers)}
    levels = {"high", "medium"} if args.include_medium else {"high"}

    latest: dict[str, dict] = {}  # last answer per brand wins
    for line in PROPOSALS.read_text().splitlines():
        rec = json.loads(line)
        latest[rec["brand_id"]] = rec
    decisions = {}
    if DECISIONS.exists():
        for line in DECISIONS.read_text().splitlines():
            d = json.loads(line)
            decisions[d["brand"]] = d
    for rec in latest.values():
        d = decisions.get(rec["brand"])
        if d:
            rec.update(manufacturer=d["set"], country=d.get("country"), confidence="high" if d["set"] else None)
    merges = json.loads(MERGES.read_text()) if MERGES.exists() else {}
    for rec in latest.values():
        if rec["manufacturer"]:
            rec["manufacturer"] = merges.get(rec["manufacturer"], rec["manufacturer"])
    chosen = [r for r in latest.values()
              if r["manufacturer"] and (r["confidence"] in levels or r["brand_id"] in add_brands)
              and r["brand_id"] not in skip_brands and norm(r["manufacturer"]) not in skip_makers]

    with db.connect() as conn:
        existing = {}
        for mid, name, name_en in conn.execute("select id::text, name, name_en from manufacturers"):
            existing[norm(name)] = mid
            if name_en:
                existing[norm(name_en)] = mid
        created = linked = already = 0
        for r in chosen:
            key = norm(r["manufacturer"])
            if key not in existing:
                existing[key] = conn.execute(
                    "insert into manufacturers(name, country) values (%s, %s) returning id::text",
                    (r["manufacturer"], r["country"]),
                ).fetchone()[0]
                created += 1
            n = conn.execute(
                "update brands set manufacturer_id = %s where id = %s and manufacturer_id is null",
                (existing[key], r["brand_id"]),
            ).rowcount
            linked += n
            already += 1 - n
        total = conn.execute("select count(*) from brands where manufacturer_id is not null").fetchone()[0]
        print(f"{len(chosen)} proposals used: {created} manufacturers created, {linked} brands linked, "
              f"{already} skipped (already had one); brands with a manufacturer now: {total}")
        if args.apply:
            conn.commit()
            print("applied")
        else:
            conn.rollback()
            print("dry run — rolled back")


if __name__ == "__main__":
    main()
