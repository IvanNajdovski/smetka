"""Barcode sightings: every barcode we find, where, and what it seemed to be.

`barcode_sightings` (migration 0114) is evidence; `gold_product_barcodes`
stays the confirmed list ("this code is this product"), which the site,
receipts and the size guards trust. Codes reach it from here only through
`promote()`.

Anything that finds a code records it with `record()`: a chain's feed, a
shop's or maker's page, GS1 Macedonia, a label, a Serbian/Croatian match, an
image read, a search index. Record what the source printed (`product_text`)
and the product it seemed to match, even when unsure: a lead with a low
confidence is still worth keeping, so the next search doesn't repeat it and
two sources naming different products show up as a conflict.

Confidence: 0.95+ only when the finding script (or a person) already checked
name, variant and size against the gold product; 0.8 a clean match; 0.5 a
lead someone should review; lower for guesses. A review that says the
source's product is not this one is `status='rejected'` and never counts.

Statuses other than `rejected` are derived by `refresh()`: `confirmed` (the
code is in gold_product_barcodes for this product), `conflict` (owned by
another product, or sightings name two products), else `lead`.

Promotion rule (`promote()`): a code nobody owns yet, whose non-rejected
sightings name exactly one gold product, released, with a valid checksum and
not an in-store code (prefix 2, EAN-8 prefix 0/2), and either one local
(Macedonian) sighting at 0.95+ or two local sources at 0.8+ that agree.
Serbian/Croatian matches, image reads and search indexes never promote on
their own. A local sighting whose printed size disagrees with the product's
blocks it.

    uv run python barcode_sightings.py backfill [--audit DIR] [--apply]
    uv run python barcode_sightings.py refresh
    uv run python barcode_sightings.py promote [--file CHECKED.csv] [--apply]
    uv run python barcode_sightings.py load CHECKED.csv [--apply]

`load` records a reviewed CSV (columns: `CHECKED_COLUMNS`); `promote --file`
looks only at that file's codes.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import Iterable, Iterator
from urllib.parse import urlparse

import db
from normalize import parse_size

# sources printed in North Macedonia: they can confirm a code for an MK pack
LOCAL_KINDS = {"chain_feed", "retailer_page", "maker_site", "gs1_mk", "label"}
KINDS = LOCAL_KINDS | {"regional", "open_food_facts", "image_read", "search_index", "manual"}
SURE = 0.95
AGREE = 0.8
# barcode_source in gold_product_barcodes for a promoted code, by sighting kind
PROMOTED_SOURCE = {
    "chain_feed": "chain",
    "retailer_page": "retailer",
    "label": "retailer",
    "maker_site": "maker",
    "gs1_mk": "gs1_mk",
}
NIL_UUID = "00000000-0000-0000-0000-000000000000"


def gtin14(code: object) -> str | None:
    """The code zero-padded to 14 digits, or None when it isn't a GTIN length."""
    digits = re.sub(r"\D", "", str(code or ""))
    return digits.zfill(14) if len(digits) in (8, 12, 13, 14) else None


def checksum_ok(code: str) -> bool:
    """GS1 check digit: weights 1, 3, 1, 3... from the right, check digit included."""
    digits = re.sub(r"\D", "", code)
    if not digits:
        return False
    total = sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(reversed(digits)))
    return total % 10 == 0


def restricted(code: str) -> bool:
    """In-store or placeholder codes, never one product everywhere: all zeros,
    GS1's restricted prefixes 02, 04, 05 and 20-29 (weighed goods, store and
    company codes, coupons; a 12-digit UPC "2..." is 02 as EAN-13), and EAN-8
    starting 0 or 2."""
    digits = re.sub(r"\D", "", code)
    if not digits.strip("0"):
        return True
    if len(digits) == 8:
        return digits[0] in "02"
    ean13 = digits.zfill(14)[1:]
    return ean13[0] == "2" or ean13[:2] in ("02", "04", "05")


def _source_of(url: str | None, default: str) -> str:
    host = urlparse(url or "").netloc.lower().removeprefix("www.")
    return (host.split(".")[0] if host else default)[:60]


_UPSERT = f"""
insert into barcode_sightings as b
  (barcode, gtin14, checksum_ok, kind, source, source_url, product_text,
   silver_product_id, gold_product_id, status, confidence, note)
values (%(barcode)s, %(gtin14)s, %(checksum_ok)s, %(kind)s, %(source)s, %(source_url)s,
        left(%(product_text)s, 400),
        (select id from silver_products where id = %(silver_product_id)s::uuid),
        (select id from gold_products where id = %(gold_product_id)s::uuid),
        %(status)s, %(confidence)s, left(%(note)s, 400))
on conflict (gtin14, source, coalesce(source_url, ''), coalesce(silver_product_id, '{NIL_UUID}'::uuid))
do update set
  seen_at = now(),
  product_text = coalesce(excluded.product_text, b.product_text),
  gold_product_id = coalesce(excluded.gold_product_id, b.gold_product_id),
  -- a review's "not this product" sticks until a review says otherwise
  status = case when excluded.status = 'rejected' or b.status = 'rejected' and excluded.status <> 'confirmed'
                then 'rejected' else b.status end,
  confidence = greatest(b.confidence, excluded.confidence),
  note = coalesce(excluded.note, b.note)
"""


def sighting(
    barcode: object,
    kind: str,
    source: str,
    *,
    source_url: str | None = None,
    product_text: str | None = None,
    silver_product_id: str | None = None,
    gold_product_id: str | None = None,
    status: str = "lead",
    confidence: float | None = None,
    note: str | None = None,
) -> dict | None:
    """One row for `record_many`, or None when the code isn't a GTIN."""
    if kind not in KINDS:
        raise ValueError(f"unknown kind {kind!r}")
    if status not in ("lead", "rejected", "confirmed"):
        raise ValueError(f"record leads or rejections, not {status!r}")
    digits = re.sub(r"\D", "", str(barcode or ""))
    g14 = gtin14(digits)
    if not g14:
        return None
    return {
        "barcode": digits,
        "gtin14": g14,
        "checksum_ok": checksum_ok(digits),
        "kind": kind,
        "source": source[:60],
        "source_url": (source_url or None) and source_url[:1000],
        "product_text": product_text or None,
        "silver_product_id": str(silver_product_id) if silver_product_id else None,
        "gold_product_id": str(gold_product_id) if gold_product_id else None,
        # 'confirmed' is refresh()'s to give; a caller's confirmation is a sure lead
        "status": "rejected" if status == "rejected" else "lead",
        "confidence": confidence,
        "note": note or None,
    }


def record_many(cur, rows: Iterable[dict | None]) -> int:
    rows = [r for r in rows if r]
    if rows:
        cur.executemany(_UPSERT, rows)
    return len(rows)


def record(cur, barcode: object, kind: str, source: str, **kw) -> bool:
    """Record one sighting (see the module docstring); False if not a GTIN."""
    return record_many(cur, [sighting(barcode, kind, source, **kw)]) == 1


REFRESH = """
-- listings' sightings follow the listing's current gold product (merges, splits)
update barcode_sightings s set gold_product_id = l.gold_product_id
from silver_products_gold_product l
where l.silver_product_id = s.silver_product_id and s.gold_product_id is distinct from l.gold_product_id;

with owner as (
  select distinct on (lpad(barcode, 14, '0')) lpad(barcode, 14, '0') as gtin14, gold_product_id
  from gold_product_barcodes order by lpad(barcode, 14, '0'), created_at
), named as (
  select gtin14, count(distinct gold_product_id) as golds
  from barcode_sightings where status <> 'rejected' and gold_product_id is not null group by gtin14
), derived as (
  select s.id,
    case when o.gold_product_id is not null and o.gold_product_id = s.gold_product_id then 'confirmed'
         when s.gold_product_id is null then 'lead'
         when o.gold_product_id is not null then 'conflict'
         when n.golds > 1 then 'conflict'
         else 'lead' end as status
  from barcode_sightings s
  left join owner o on o.gtin14 = s.gtin14
  left join named n on n.gtin14 = s.gtin14
  where s.status <> 'rejected'
)
update barcode_sightings s set status = d.status from derived d
where d.id = s.id and s.status <> d.status;
"""


def refresh(cur) -> dict[str, int]:
    cur.execute(REFRESH)
    cur.execute("select status, count(*) from barcode_sightings group by 1 order by 1")
    return dict(cur.fetchall())


# ---------------------------------------------------------------- promotion

CANDIDATES = """
with owned as (select distinct lpad(barcode, 14, '0') as gtin14 from gold_product_barcodes),
live as (
  select * from barcode_sightings
  where status <> 'rejected' and gold_product_id is not null
    and gtin14 not in (select gtin14 from owned)
), one_product as (
  select gtin14 from live group by gtin14 having count(distinct gold_product_id) = 1
)
select l.gtin14, l.barcode, l.kind, l.source, l.source_url, l.product_text,
       coalesce(l.confidence, 0)::float as confidence, l.checksum_ok,
       g.id::text as gold_id, g.canonical_name, g.status as gold_status,
       g.size_value::float as size_value, g.size_unit, g.package_size
from live l
join one_product p using (gtin14)
join gold_products g on g.id = l.gold_product_id
order by l.gtin14, l.confidence desc nulls last
"""


def size_agrees(product_text: str | None, size_value, size_unit, package_size) -> bool | None:
    """Whether the size a source printed matches the gold product's: None when
    either side has no size to compare. Per-piece or whole-pack totals both
    count (a page may print "4x200g" or "800g")."""
    if not product_text or size_value is None or not size_unit:
        return None
    parsed = parse_size(product_text)
    if not parsed or parsed.unit != size_unit:
        return None if not parsed else False
    count = parsed.package_count or 1
    gold_count = package_size or 1
    near = lambda a, b: abs(a - b) <= 0.02 * max(a, b)
    return near(parsed.value, size_value) or near(parsed.value * count, size_value * gold_count)


def decide(rows: list[dict]) -> tuple[bool, str]:
    """Promote one code? `rows` are its live sightings, all naming one product."""
    first = rows[0]
    if not first["checksum_ok"]:
        return False, "bad checksum"
    if restricted(first["barcode"]):
        return False, "in-store code"
    if first["gold_status"] != "released":
        return False, "product not released"
    if re.search(r"рефус|refus", first["canonical_name"] or "", re.I):
        return False, "loose product"
    local = [r for r in rows if r["kind"] in LOCAL_KINDS]
    for r in local:
        if size_agrees(r["product_text"], r["size_value"], r["size_unit"], r["package_size"]) is False:
            return False, f"size differs at {r['source']}: {r['product_text']}"
    if any(r["confidence"] >= SURE for r in local):
        return True, "checked local source"
    agreeing = {r["source"] for r in local if r["confidence"] >= AGREE}
    if len(agreeing) >= 2:
        return True, "two local sources: " + ", ".join(sorted(agreeing))
    return False, "not enough local evidence"


def promote(cur, apply: bool, only: set[str] | None = None) -> list[dict]:
    """`only`: limit to these gtin14 codes (default: every unowned code)."""
    cur.execute(CANDIDATES)
    cols = [c.name for c in cur.description]
    by_code: dict[str, list[dict]] = {}
    for row in cur.fetchall():
        r = dict(zip(cols, row))
        by_code.setdefault(r["gtin14"], []).append(r)
    results = []
    for code, rows in by_code.items():
        if only is not None and code not in only:
            continue
        ok, why = decide(rows)
        best = max((r for r in rows if r["kind"] in LOCAL_KINDS), key=lambda r: r["confidence"], default=rows[0])
        results.append({
            "gtin14": code, "barcode": best["barcode"], "gold_id": best["gold_id"],
            "product": best["canonical_name"], "promote": ok, "why": why,
            "evidence": f"{best['kind']}:{best['source']}: {best['product_text'] or best['source_url'] or ''}"[:400],
            "source": PROMOTED_SOURCE.get(best["kind"], "manual"), "confidence": min(best["confidence"], 1.0),
        })
    if apply:
        for r in results:
            if not r["promote"]:
                continue
            cur.execute(
                """insert into gold_product_barcodes (gold_product_id, barcode, source, matched_from, confidence)
                   select %s, %s, %s::barcode_source, %s, %s
                   where not exists (select from gold_product_barcodes b where lpad(b.barcode, 14, '0') = %s)
                   on conflict (barcode) do nothing returning id""",
                (r["gold_id"], r["barcode"], r["source"], r["evidence"], round(r["confidence"], 3), r["gtin14"]),
            )
            r["inserted_id"] = (row := cur.fetchone()) and str(row[0])
        refresh(cur)
    return results


# ---------------------------------------------------------------- backfill

LABEL_KINDS = {
    "paket": "retailer_page", "dm": "retailer_page", "lilly": "retailer_page",
    "gs1_mk": "gs1_mk", "manufacturer": "maker_site",
    "konzum": "regional", "open_food_facts_page": "open_food_facts",
}


def from_database(cur) -> Iterator[dict | None]:
    # codes the chains print in their own lists, per listing
    cur.execute("""
        select r.barcode, c.slug, r.silver_product_id, min(r.raw_string)
        from raw_products r join chains c on c.id = r.chain_id
        where r.barcode is not null group by 1, 2, 3""")
    for code, slug, silver, raw in cur.fetchall():
        yield sighting(code, "chain_feed", slug, product_text=raw, silver_product_id=silver, confidence=0.9)
    # codes on silver no listing printed: matched from other markets (dm)
    cur.execute("""
        select s.barcode, c.slug, s.id, s.raw_string
        from silver_products s join chains c on c.id = s.chain_id
        where s.barcode is not null and not exists (
          select from raw_products r where r.silver_product_id = s.id and r.barcode = s.barcode)""")
    for code, slug, silver, raw in cur.fetchall():
        yield sighting(code, "regional", f"{slug}_match", product_text=raw, silver_product_id=silver, confidence=0.7,
                       note="silver barcode matched from another market")
    # label pages (fetched mostly by a code we already hold)
    cur.execute("""
        select p.barcode, p.source, p.source_url, coalesce(p.gold_product_id, b.gold_product_id)
        from product_label_data p
        left join gold_product_barcodes b on lpad(b.barcode, 14, '0') = lpad(p.barcode, 14, '0')
        where p.barcode is not null and p.found""")
    for code, source, url, gold in cur.fetchall():
        yield sighting(code, LABEL_KINDS.get(source, "label"), source, source_url=url, gold_product_id=gold, confidence=0.8)


def from_gold_barcodes(cur) -> Iterator[dict | None]:
    """Confirmed codes with no sighting for their product yet (rs/hr matches,
    GS1, hand-entered, Paket's codes stored as 'chain')."""
    cur.execute("""
        select b.barcode, b.source::text, b.matched_from, b.gold_product_id, b.confidence::float
        from gold_product_barcodes b
        where not exists (select from barcode_sightings s
                          where s.gtin14 = lpad(b.barcode, 14, '0') and s.gold_product_id = b.gold_product_id)""")
    for code, source, matched, gold, conf in cur.fetchall():
        prefix = (matched or "").split(":", 1)[0].strip().lower()
        if source == "chain" and prefix == "paket":
            kind, src = "retailer_page", "paket"
        elif source == "chain":
            kind, src = "chain_feed", prefix or "chain"
        elif source in ("rs_match", "hr_match"):
            kind, src = "regional", source
        elif source == "gs1_mk":
            kind, src = "gs1_mk", "gs1_mk"
        else:
            kind, src = "manual", source
        yield sighting(code, kind, src, product_text=matched, gold_product_id=gold, confidence=conf)


# the December 2026 audit (PR #249's docs/barcode-audit-2026-12-21): file ->
# (code column, gold column, text column, url column, decision column,
#  kind, {decision prefix: confidence, or "rejected"})
AUDIT = {
    "search5000-all-results": ("listed_code", "gold_product_id", "listing", "source", "status", "retailer_page",
                               {"Imported": 0.95, "Name or variant differs": "rejected"}),
    "priority90-review-results": ("barcode", "gold_id", "listing", "source", "decision", "retailer_page",
                                  {"Imported": 0.95}),
    "search100-results": ("barcode", "gold_id", "paket_title", "source", "decision", "retailer_page", {"Hold": 0.3}),
    "retailer-review": ("code", "gold_id", "title", "url", "review", "retailer_page", {}),
    "gs1-candidates": ("gtin14", "gold_id", "gs1", "source", "decision", "gs1_mk", {}),
    "phase2-conflicts": ("barcode", "target_id", "paket", "source", "review", "retailer_page", {}),
    "experiments-image-reads": ("code", "gold_id", "product", "source", "result", "image_read",
                                {"Different linked code": 0.3, "Control differs": 0.3}),
    "experiments-benchmark": ("regional_code", "gold_id", "regional_name", "", "result", "regional",
                              {"Agrees": 0.8, "Disagrees": "rejected"}),
    "bl100-results": ("possible_code", "gold_id", "barcode_list", "", "result", "search_index",
                      {"Strong two-source match": 0.7, "Unverified lead": 0.3}),
}


def from_audit(folder: Path) -> Iterator[dict | None]:
    for name, (code_col, gold_col, text_col, url_col, decision_col, kind, rules) in AUDIT.items():
        path = folder / f"{name}.csv"
        if not path.exists():
            print(f"  (no {path.name})", file=sys.stderr)
            continue
        with path.open(newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                decision = (row.get(decision_col) or "").strip()
                rule = next((v for k, v in rules.items() if decision.startswith(k)), 0.5)
                url = (row.get(url_col) or "").strip() if url_col else ""
                url = url if url.startswith("http") else None
                default = "image" if kind == "image_read" else "barcode-list" if kind == "search_index" else name
                source = (f"regional:{row.get('retailer') or 'unknown'}" if kind == "regional"
                          else "gs1_mk" if kind == "gs1_mk" else _source_of(url, default))
                yield sighting(
                    row.get(code_col), kind, source, source_url=url, product_text=row.get(text_col),
                    gold_product_id=row.get(gold_col) or None,
                    status="rejected" if rule == "rejected" else "lead",
                    confidence=None if rule == "rejected" else rule,
                    note=f"audit 2026-12-21 {name}: {decision}"[:400],
                )


# ---------------------------------------------------------------- checked files

CHECKED_COLUMNS = ("barcode", "gold_product_id", "product_name", "kind", "source", "source_url",
                   "product_text", "status", "confidence", "note")


def read_checked(path: Path) -> list[dict]:
    with path.open(newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if missing := set(CHECKED_COLUMNS) - set(reader.fieldnames or ()):
            raise ValueError(f"{path.name}: missing columns {sorted(missing)}")
        return list(reader)


def load_checked(cur, rows: list[dict]) -> tuple[int, list[str]]:
    """Record a reviewed file's rows. A row whose product is gone or renamed
    since the review is skipped and reported: its check no longer holds."""
    cur.execute("select id::text, canonical_name from gold_products where id = any(%s::uuid[])",
                ([r["gold_product_id"] for r in rows],))
    names = dict(cur.fetchall())
    good, problems = [], []
    for r in rows:
        name = names.get(r["gold_product_id"])
        if name != r["product_name"]:
            problems.append(f"{r['barcode']} {r['product_name']}: " + (f"now {name}" if name else "product is gone"))
            continue
        s = sighting(r["barcode"], r["kind"], r["source"], source_url=r["source_url"] or None,
                     product_text=r["product_text"] or None, gold_product_id=r["gold_product_id"],
                     status=r["status"], confidence=float(r["confidence"]) if r["confidence"] else None,
                     note=r["note"] or None)
        if s is None:
            problems.append(f"{r['barcode']} {r['product_name']}: not a GTIN")
            continue
        good.append(s)
    return record_many(cur, good), problems


def report(cur) -> None:
    cur.execute("""select kind, status, count(*) from barcode_sightings group by 1, 2 order by 1, 2""")
    for kind, status, n in cur.fetchall():
        print(f"  {kind:16} {status:10} {n}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("backfill", help="record the codes we already hold")
    b.add_argument("--audit", type=Path, help="folder with the December audit's CSVs")
    b.add_argument("--apply", action="store_true")
    b.add_argument("--report", dest="dry_run_report", action="store_true", help="print counts by kind and status")
    sub.add_parser("refresh", help="recompute statuses")
    p = sub.add_parser("promote", help="copy proven codes into gold_product_barcodes")
    p.add_argument("--apply", action="store_true")
    p.add_argument("--file", type=Path, help="only the codes in this checked CSV")
    c = sub.add_parser("load", help="record a reviewed CSV")
    c.add_argument("file", type=Path)
    c.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    with db.connect() as conn, conn.cursor() as cur:
        if args.cmd == "backfill":
            for label, rows in [("database", from_database(cur)),
                                ("audit", from_audit(args.audit) if args.audit else iter(()))]:
                rows = list(rows)
                print(f"{label}: {len([r for r in rows if r])} sightings ({len([r for r in rows if not r])} not a GTIN)")
                record_many(cur, rows)
            refresh(cur)  # listings' sightings get their gold product before the next step compares
            print(f"gold_product_barcodes: {record_many(cur, list(from_gold_barcodes(cur)))} sightings")
            print("statuses:", refresh(cur))
            if args.dry_run_report:
                report(cur)
            if args.apply:
                conn.commit()
            else:
                conn.rollback()
                print("dry run: nothing written (--apply to write)")
        elif args.cmd == "load":
            count, problems = load_checked(cur, read_checked(args.file))
            print(f"{count} sightings recorded, {len(problems)} skipped")
            for line in problems:
                print(f"  skipped: {line}")
            print("statuses:", refresh(cur))
            if args.apply:
                conn.commit()
            else:
                conn.rollback()
                print("dry run: nothing written (--apply to write)")
        elif args.cmd == "refresh":
            print("statuses:", refresh(cur))
            conn.commit()
        else:
            only = {gtin14(r["barcode"]) for r in read_checked(args.file)} if args.file else None
            results = promote(cur, args.apply, only)
            yes = [r for r in results if r["promote"]]
            reasons: dict[str, int] = {}
            for r in results:
                if not r["promote"]:
                    key = r["why"].split(":")[0]
                    reasons[key] = reasons.get(key, 0) + 1
            print(f"{len(results)} unowned codes naming one product: {len(yes)} to promote; held: {reasons}")
            for r in yes[:25]:
                print(f"  {r['barcode']}  {r['product']}  <- {r['why']}; {r['evidence'][:90]}")
            log = Path(__file__).resolve().parents[2] / "data" / "logs" / (
                f"barcode_promotions_{datetime.now():%Y%m%d-%H%M%S}{'' if args.apply else '_dry'}.json")
            log.parent.mkdir(parents=True, exist_ok=True)
            log.write_text(json.dumps(results, ensure_ascii=False, indent=1))
            print(f"log: {log}")
            if args.apply:
                conn.commit()
            else:
                conn.rollback()


if __name__ == "__main__":
    main()
