"""Measure price storage: table sizes and the read/write queries the app runs
(docs/price-storage.md). Run it before and after the migration and compare
the two reports.

    uv run bench_price_storage.py --layout old [--runs 7]
    uv run bench_price_storage.py --layout new

Read-only except the write test, which runs in a transaction that is rolled
back. Samples are drawn with a fixed seed, so both layouts query the same
products, stores and dates. Writes data/logs/price_storage_<layout>_<ts>.json
and .md.
"""
import argparse, json, random, statistics, time
from datetime import datetime, timezone
from pathlib import Path
import db

SEED = 20261101
LOGS = Path(__file__).resolve().parents[2] / "data" / "logs"

# Tables each layout keeps prices in (sizes include their indexes and TOAST).
TABLES = {
    "old": ["price_observations"],
    "new": ["raw_products", "store_days", "prices", "price_stores"],
}

# joins shared by the "new" queries: store span -> price -> listing
SPANS = """price_stores l join prices pp on pp.id = l.price_id
           join raw_products r on r.id = pp.raw_product_id"""
STORE_NO = "(select store_no from stores where id = %(store_id)s)"

# One SQL per query and layout. %(...)s parameters come from sample().
QUERIES = {
    "old": {
        # receipts.service: latest price per product at the receipt's store, on or before the purchase date
        "receipt_match": """
            select distinct on (po.silver_product_id) po.silver_product_id, po.price
            from price_observations po
            where po.silver_product_id = any(%(silver_ids)s::uuid[]) and po.store_id = %(store_id)s
              and po.observed_on < %(day)s::date + 1 and po.observed_on > %(day)s::date - 30
            order by po.silver_product_id, po.observed_on desc""",
        # watchlist.service: latest in-stock price per store for one gold product's members
        "watchlist_gold": """
            select distinct on (po.store_id) po.store_id, po.price
            from price_observations po join silver_products_gold_product m on m.silver_product_id = po.silver_product_id
            where m.gold_product_id = %(gold_id)s and po.in_stock and po.observed_on > %(day)s::date - 30
            order by po.store_id, po.observed_on desc""",
        # catalog-admin.service: latest price for a page of silver products
        "latest_price_page": """
            select distinct on (silver_product_id) silver_product_id, price
            from price_observations where silver_product_id = any(%(silver_ids)s::uuid[])
            order by silver_product_id, observed_on desc""",
        # product page (planned): daily price history of one product across all stores
        "product_history": """
            select observed_on::date, min(price), max(price), count(*)
            from price_observations where silver_product_id = %(silver_id)s group by 1 order by 1""",
        # personal inflation (planned): one chain's average shelf price per day
        "chain_daily_avg": """
            select po.observed_on::date, avg(po.price), count(*)
            from price_observations po join stores st on st.id = po.store_id
            where st.chain_id = %(chain_id)s group by 1 order by 1""",
    },
    "new": {
        "receipt_match": f"""
            select distinct on (r.silver_product_id) r.silver_product_id, pp.price from {SPANS}
            where r.silver_product_id = any(%(silver_ids)s::uuid[]) and l.store_no = {STORE_NO}
              and l.first_seen <= %(day)s::date and l.last_seen > %(day)s::date - 30
            order by r.silver_product_id, l.last_seen desc""",
        "watchlist_gold": f"""
            select distinct on (l.store_no) l.store_no, pp.price from {SPANS}
            join silver_products_gold_product m on m.silver_product_id = r.silver_product_id
            where m.gold_product_id = %(gold_id)s and pp.in_stock and l.last_seen > %(day)s::date - 30
            order by l.store_no, l.last_seen desc""",
        "latest_price_page": f"""
            select distinct on (r.silver_product_id) r.silver_product_id, pp.price from {SPANS}
            where r.silver_product_id = any(%(silver_ids)s::uuid[])
            order by r.silver_product_id, l.last_seen desc""",
        "product_history": f"""
            select d.day, min(pp.price), max(pp.price), count(*) from {SPANS}
            join store_days d on d.store_no = l.store_no and d.day between l.first_seen and l.last_seen
            where r.silver_product_id = %(silver_id)s group by 1 order by 1""",
        "chain_daily_avg": """
            select d.day, avg(pp.price), count(*)
            from price_stores l join prices pp on pp.id = l.price_id
            join store_days d on d.store_no = l.store_no and d.day between l.first_seen and l.last_seen
            where pp.chain_id = %(chain_id)s group by 1 order by 1""",
    },
}


def sample(conn) -> dict:
    """Fixed draws, the same for both layouts (picked from silver, gold and stores)."""
    rnd = random.Random(SEED)
    silver = [str(r[0]) for r in conn.execute(
        "select id from silver_products where id in (select silver_product_id from silver_products_gold_product) order by id")]
    gold = [str(r[0]) for r in conn.execute(
        "select id from gold_products where id in (select gold_product_id from silver_products_gold_product) order by id")]
    stores = conn.execute("select id::text, chain_id::text from stores order by id").fetchall()
    store_id, chain_id = rnd.choice(stores)
    return {"silver_ids": rnd.sample(silver, 50), "silver_id": rnd.choice(silver), "gold_id": rnd.choice(gold),
            "store_id": store_id, "chain_id": chain_id, "day": "2026-10-11"}


def sizes(conn, tables: list[str]) -> dict:
    out = {}
    for t in tables:
        row = conn.execute(f"""select pg_total_relation_size('{t}'), pg_relation_size('{t}'),
                                      pg_indexes_size('{t}'), (select count(*) from {t})""").fetchone()
        out[t] = {"total_bytes": row[0], "table_bytes": row[1], "index_bytes": row[2], "rows": row[3]}
    return out


def time_query(conn, sql: str, params: dict, runs: int) -> dict:
    conn.execute(sql, params).fetchall()  # warm the cache once; the median is over warm runs
    ms = []
    for _ in range(runs):
        t = time.perf_counter()
        n = len(conn.execute(sql, params).fetchall())
        ms.append((time.perf_counter() - t) * 1000)
    return {"median_ms": round(statistics.median(ms), 2), "max_ms": round(max(ms), 2), "rows": n}


def write_test_old(conn, chain_id: str) -> dict:
    """Re-insert one chain-day the way parse.py does (temp table + one insert), rolled back."""
    day = conn.execute("""select max(po.observed_on)::date from price_observations po join stores st on st.id = po.store_id
                          where st.chain_id = %s""", (chain_id,)).fetchone()[0]
    with conn.transaction(force_rollback=True):
        conn.execute("""create temp table bench_day on commit drop as
                        select po.* from price_observations po join stores st on st.id = po.store_id
                        where st.chain_id = %s and po.observed_on::date = %s""", (chain_id, day))
        conn.execute("delete from price_observations po using bench_day b where po.id = b.id")
        t = time.perf_counter()
        n = conn.execute("insert into price_observations select * from bench_day").rowcount
        ms = (time.perf_counter() - t) * 1000
    return {"day": str(day), "rows": n, "ms": round(ms, 1)}


SPAN_VALUES = "price, unit_price, regular_price, discount_pct, is_promo, promo_start, promo_end, in_stock"


def write_test_new(conn, chain_id: str) -> dict:
    """Undo the chain's last day, then write it again the way parse.py will:
    store_days, new prices (on conflict do nothing), extend each store span
    that ended on the store's previous parsed day at the same price, insert
    the rest. Rolled back."""
    day = conn.execute("select max(d.day) from store_days d join stores st on st.store_no = d.store_no where st.chain_id = %s",
                       (chain_id,)).fetchone()[0]
    p = {"c": chain_id, "d": day}
    vals = SPAN_VALUES.split(", ")
    chain_stores = "(select store_no from stores where chain_id = %(c)s)"
    prev_day = "(select max(day) from store_days d where d.store_no = {0}.store_no and d.day < %(d)s)"
    with conn.transaction(force_rollback=True):
        conn.execute(f"""create temp table bench_day on commit drop as
                         select store_no, raw_product_id, {SPAN_VALUES} from price_observations_v
                         where store_no in {chain_stores} and observed_on::date = %(d)s""", p)
        # undo the day: spans that started on it go, spans that ran through it end the day before
        conn.execute(f"delete from price_stores where first_seen = %(d)s and store_no in {chain_stores}", p)
        conn.execute(f"update price_stores l set last_seen = {prev_day.format('l')} where last_seen = %(d)s and store_no in {chain_stores}", p)
        conn.execute(f"delete from store_days where day = %(d)s and store_no in {chain_stores}", p)
        t = time.perf_counter()
        conn.execute("insert into store_days select distinct store_no, %(d)s::date from bench_day", p)
        conn.execute(f"""insert into prices (raw_product_id, chain_id, {SPAN_VALUES})
                         select distinct raw_product_id, %(c)s::uuid, {SPAN_VALUES} from bench_day on conflict do nothing""", p)
        conn.execute(f"""create temp table bench_link on commit drop as
                         select b.store_no, pp.id price_id from bench_day b join prices pp
                         on pp.raw_product_id = b.raw_product_id and {" and ".join(f"pp.{x} is not distinct from b.{x}" for x in vals)}""")
        extended = conn.execute(f"""
            update price_stores l set last_seen = %(d)s from bench_link b
            where l.price_id = b.price_id and l.store_no = b.store_no and l.last_seen = {prev_day.format('b')}""", p).rowcount
        inserted = conn.execute("""
            insert into price_stores (price_id, store_no, first_seen, last_seen)
            select b.price_id, b.store_no, %(d)s, %(d)s from bench_link b
            where not exists (select 1 from price_stores l where l.price_id = b.price_id
                              and l.store_no = b.store_no and l.last_seen = %(d)s)""", p).rowcount
        ms = (time.perf_counter() - t) * 1000
        rows = conn.execute("select count(*) from bench_day").fetchone()[0]
    return {"day": str(day), "rows": rows, "extended": extended, "inserted": inserted, "ms": round(ms, 1)}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--layout", choices=list(TABLES), required=True)
    ap.add_argument("--runs", type=int, default=7)
    args = ap.parse_args()
    with db.connect() as conn:
        params = sample(conn)
        report = {"layout": args.layout, "at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                  "database_bytes": conn.execute("select pg_database_size(current_database())").fetchone()[0],
                  "tables": sizes(conn, TABLES[args.layout]), "queries": {}, "sample": params}
        for name, sql in QUERIES[args.layout].items():
            report["queries"][name] = time_query(conn, sql, params, args.runs)
            print(f"{name:18} {report['queries'][name]}")
        write_test = {"old": write_test_old, "new": write_test_new}[args.layout]
        report["write_one_chain_day"] = write_test(conn, params["chain_id"])
        print("write", report["write_one_chain_day"])
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out = LOGS / f"price_storage_{args.layout}_{stamp}.json"
    out.write_text(json.dumps(report, indent=1, default=str))
    mb = lambda b: f"{b / 2**20:,.0f} MB"
    lines = [f"# Price storage — {args.layout} layout, {report['at']}", "",
             f"Database: {mb(report['database_bytes'])}", "", "| Table | Rows | Table | Indexes | Total |", "|---|---|---|---|---|"]
    lines += [f"| {t} | {s['rows']:,} | {mb(s['table_bytes'])} | {mb(s['index_bytes'])} | {mb(s['total_bytes'])} |"
              for t, s in report["tables"].items()]
    lines += ["", "| Query | Median ms | Max ms | Rows |", "|---|---|---|---|"]
    lines += [f"| {q} | {r['median_ms']} | {r['max_ms']} | {r['rows']} |" for q, r in report["queries"].items()]
    if "write_one_chain_day" in report:
        w = report["write_one_chain_day"]
        lines += ["", f"Write one chain-day ({w['day']}, {w['rows']:,} rows): {w['ms']} ms"]
    out.with_suffix(".md").write_text("\n".join(lines) + "\n")
    print("report", out.with_suffix(".md"))


if __name__ == "__main__":
    main()
