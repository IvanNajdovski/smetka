"""Checks the span price tables (docs/price-storage.md) before
price_observations is dropped. Read-only: the re-parse check runs inside a
transaction that is rolled back.

    uv run check_price_store.py               # last 7 parsed days
    uv run check_price_store.py --days 14 --sample 5

One PASS/WARN/FAIL line per check, exit code 1 on any FAIL:

1. coverage   every archived chain-day since --since has its stores in store_days
              (older days archived during the import pause only warn)
2. archive    sampled stores' files, parsed again, equal the view's rows for
              the latest day (run it after the day's ingest has finished:
              files archived later than the parse can differ)
3. spans      no overlapping spans; spans stay a small share of listing-days
4. growth     size of the new tables, and MB per day since the last run
5. reparse    writing a day again changes nothing (rolled back)
"""
import argparse, json, random, statistics
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

import db
import parse
from price_store import write_chain_day

SIZE_LOG = Path(__file__).resolve().parents[2] / "data" / "logs" / "price_store_sizes.json"
COMPARED = ["price", "unit_price", "regular_price", "discount_pct", "is_promo", "in_stock"]
TABLES = ["raw_products", "prices", "price_stores", "store_days"]
results: list[tuple[str, str, str]] = []


def report(status: str, check: str, detail: str) -> None:
    results.append((status, check, detail))
    print(f"{status:4} {check:9} {detail}", flush=True)


def parsed_days(conn, n: int) -> list[date]:
    return [r[0] for r in conn.execute("select distinct day from store_days order by day desc limit %s", (n,))][::-1]


def manifest(day: date) -> dict:
    p = parse.MANIFESTS / f"{day.isoformat()}.json"
    return json.loads(p.read_text())["chains"] if p.exists() else {}


def check_coverage(conn, days: list[date], since: date) -> None:
    counts = {(r[0], r[1]): r[2] for r in conn.execute("""
        select d.day, c.slug, count(*) from store_days d join stores s on s.store_no = d.store_no
        join chains c on c.id = s.chain_id where d.day = any(%s) group by 1, 2""", (days,))}
    missing, low, old_gaps = [], [], {}
    for day in days:
        for slug, entry in manifest(day).items():
            if slug not in parse.PARSERS or not entry.get("files"):
                continue  # a chain whose site was down that day has nothing to store
            n = counts.get((day, slug), 0)
            if n == 0:
                if day < since:  # archived while price imports were paused: a backfill job, not a writer bug
                    old_gaps.setdefault(day, []).append(slug)
                else:
                    missing.append(f"{day} {slug}")
                continue
            usual = statistics.median([counts.get((d, slug), 0) for d in days if counts.get((d, slug))])
            if n < 0.8 * usual:
                low.append(f"{day} {slug} {n}/{usual:.0f}")
    if old_gaps:
        report("WARN", "coverage", "archived before " + str(since) + " but never parsed (backfill with parse.py): "
               + "; ".join(f"{d} {len(c)} chain(s)" for d, c in sorted(old_gaps.items())))
    if missing:
        report("FAIL", "coverage", f"archived but not stored: {', '.join(missing)}")
    elif low:
        report("WARN", "coverage", f"fewer stores than usual: {', '.join(low)}")
    else:
        report("PASS", "coverage", f"since {since}: every archived chain-day stored")


def _num(v) -> Decimal:
    # numeric(10,2) rounds half up (1.275 -> 1.28); Python's round() on a float gives 1.27
    return Decimal(str(v)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _key(row: dict) -> tuple:
    return (row["raw_string"],) + tuple(None if row.get(k) is None else (bool(row[k]) if k in ("is_promo", "in_stock") else _num(row[k]))
                                        for k in COMPARED)


def check_archive(conn, day: date, sample: int) -> None:
    compared = mismatched = 0
    examples = []
    for slug, entry in manifest(day).items():
        parser = parse.PARSERS.get(slug)
        if parser is None or not entry.get("files"):
            continue
        # sample whole stores: a store's day can span several page files
        _, stores = parse.store_lookup(conn, slug)
        by_store: dict[str, list] = {}
        for f in entry["files"]:
            if (m := parse._STORE_LABEL_RE.match(f["label"])) and m.group(1) in stores:
                by_store.setdefault(m.group(1), []).append(f)
        picked = random.Random(f"{day}{slug}").sample(sorted(by_store), min(sample, len(by_store)))
        files = [f for ext in picked for f in by_store[ext]]
        _, batch, read, _, _ = parse.read_chain_day(conn, slug, {"files": files}, parser)
        for store_id in read:
            want = {_key(r) for (s, _), r in batch.items() if s == store_id}
            got = {_key(dict(zip(["raw_string", *COMPARED], r))) for r in conn.execute(f"""
                select raw_string, {", ".join(COMPARED)} from price_observations_v
                where store_id = %s and observed_on = (%s::timestamp at time zone 'UTC')""", (store_id, day))}
            compared += 1
            if want != got:
                mismatched += 1
                examples.append(f"{slug} store {store_id}: {len(want - got)} missing, {len(got - want)} extra")
    if mismatched:
        report("FAIL", "archive", f"{day}: {mismatched}/{compared} store file(s) differ; " + "; ".join(examples[:3]))
    else:
        report("PASS", "archive", f"{day}: {compared} sampled store file(s) equal the stored rows")


def check_spans(conn, days: list[date]) -> None:
    overlap = conn.execute("""
        select count(*) from price_stores a join prices pa on pa.id = a.price_id
        join price_stores b on b.store_no = a.store_no and b.ctid <> a.ctid
        join prices pb on pb.id = b.price_id and pb.raw_product_id = pa.raw_product_id
        where a.last_seen >= %s and b.last_seen >= %s
          and a.first_seen <= b.last_seen and b.first_seen <= a.last_seen""", (days[0], days[0])).fetchone()[0]
    listing_days = conn.execute("""
        select count(*) from price_stores ps join store_days d on d.store_no = ps.store_no
         and d.day between greatest(ps.first_seen, %s) and least(ps.last_seen, %s)""", (days[0], days[-1])).fetchone()[0]
    started = conn.execute("select count(*) from price_stores where first_seen between %s and %s and first_seen > %s",
                           (days[0], days[-1], days[0])).fetchone()[0]
    share = started / max(listing_days, 1)
    if overlap:
        report("FAIL", "spans", f"{overlap} overlapping span pair(s) for one listing at one store")
    elif share > 0.15:
        report("WARN", "spans", f"{started:,} spans started for {listing_days:,} listing-days ({share:.1%}): prices change often or spans aren't extending")
    else:
        report("PASS", "spans", f"no overlaps; {started:,} spans started for {listing_days:,} listing-days ({share:.1%})")


def check_growth(conn) -> None:
    sizes = {t: conn.execute("select pg_total_relation_size(%s)", (t,)).fetchone()[0] for t in TABLES}
    total = sum(sizes.values())
    history = json.loads(SIZE_LOG.read_text()) if SIZE_LOG.exists() else []
    now = datetime.now().isoformat(timespec="seconds")
    detail = f"new tables {total / 2**20:,.0f} MB (" + ", ".join(f"{t} {s / 2**20:,.0f}" for t, s in sizes.items()) + ")"
    status = "PASS"
    if history:
        last = history[-1]
        days = (datetime.fromisoformat(now) - datetime.fromisoformat(last["at"])).total_seconds() / 86400
        if days >= 0.5:
            per_day = (total - last["bytes"]) / 2**20 / days
            detail += f"; {per_day:,.1f} MB/day since {last['at'][:10]}"
            status = "WARN" if per_day > 100 else "PASS"  # measured ~16-20 MB per parsed day
    history.append({"at": now, "bytes": total, "tables": sizes})
    SIZE_LOG.parent.mkdir(parents=True, exist_ok=True)
    SIZE_LOG.write_text(json.dumps(history[-60:], indent=1))
    report(status, "growth", detail)


def check_reparse(conn, day: date) -> None:
    # the smallest chain that day keeps this quick; everything is rolled back
    entries = {s: e for s, e in manifest(day).items() if s in parse.PARSERS and e.get("files")}
    if not entries:
        report("WARN", "reparse", f"{day}: no manifest to re-parse")
        return
    slug = min(entries, key=lambda s: len(entries[s]["files"]))
    snapshot = "select pp.id, ps.store_no, ps.first_seen, ps.last_seen from price_stores ps join prices pp on pp.id = ps.price_id where pp.chain_id = %s order by 1, 2, 3"
    try:
        chain_id, batch, read, _, _ = parse.read_chain_day(conn, slug, entries[slug], parse.PARSERS[slug])
        before = conn.execute(snapshot, (chain_id,)).fetchall()
        write_chain_day(conn, chain_id, day, list(batch.values()), read)
        after = conn.execute(snapshot, (chain_id,)).fetchall()
    finally:
        conn.rollback()
    if before == after:
        report("PASS", "reparse", f"{day} {slug}: writing the day again changed nothing ({len(before):,} spans)")
    else:
        report("FAIL", "reparse", f"{day} {slug}: spans changed on re-write ({len(before):,} -> {len(after):,})")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=7, help="parsed days to check (default 7)")
    ap.add_argument("--sample", type=int, default=3, help="stores per chain for the archive check (default 3)")
    ap.add_argument("--since", type=date.fromisoformat, default=date(2026, 11, 3),
                    help="first day written by parse.py's span writer (default 2026-11-03); older gaps only warn")
    args = ap.parse_args()
    with db.connect() as conn:
        days = parsed_days(conn, args.days)
        print(f"checking {len(days)} parsed day(s): {days[0]} .. {days[-1]}")
        check_coverage(conn, days, args.since)
        check_archive(conn, days[-1], args.sample)
        check_spans(conn, days)
        check_growth(conn)
        check_reparse(conn, days[-1])
        conn.rollback()
    failed = sum(1 for s, *_ in results if s == "FAIL")
    print(f"\n{len(results)} checks: {failed} failed, {sum(1 for s, *_ in results if s == 'WARN')} warning(s)")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
