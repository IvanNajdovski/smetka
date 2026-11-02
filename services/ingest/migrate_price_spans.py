"""Fill raw_products, store_days, prices and price_stores (migration 0046,
docs/price-storage.md) from price_observations, one chain at a time, and
verify each chain: the price_observations_v view must give back every
(store, raw_string, day) with the same values, compared both ways.

    uv run migrate_price_spans.py                 # every chain
    uv run migrate_price_spans.py --chains spar   # re-run some chains
    uv run migrate_price_spans.py --verify-only
    uv run migrate_price_spans.py --sync-silver   # re-copy silver links after new silver

Re-running a chain deletes its new rows first. price_observations is only
read. Commits per chain; a chain that fails verification is rolled back.

Since the switch (2026-11-03) parse.py writes the new tables and
price_observations is frozen, so filling or syncing from it would throw
away newer prices and silver links: both need --overwrite-from-old.
"""
import argparse, time
import db

# the values of a price; any difference makes it another prices row
VALUES = ["price", "unit_price", "regular_price", "discount_pct", "is_promo", "promo_start", "promo_end", "in_stock"]
COLS = ", ".join(VALUES)
SAME = " and ".join(f"p.{v} is not distinct from po.{v}" for v in VALUES)


def chain_ids(conn, slugs: list[str] | None) -> list[tuple[str, str]]:
    rows = conn.execute("""select c.id::text, c.slug from chains c
                           where exists (select 1 from stores st join price_observations po on po.store_id = st.id
                                         where st.chain_id = c.id limit 1) order by c.slug""").fetchall()
    return [r for r in rows if not slugs or r[1] in slugs]


def fill(conn, chain_id: str) -> None:
    stores = "(select id from stores where chain_id = %(c)s)"
    p = {"c": chain_id}
    conn.execute("delete from price_stores where price_id in (select id from prices where chain_id = %(c)s)", p)
    conn.execute("delete from prices where chain_id = %(c)s", p)
    conn.execute("delete from store_days where store_no in (select store_no from stores where chain_id = %(c)s)", p)
    conn.execute("delete from raw_products where chain_id = %(c)s", p)
    # one row per listing: its latest description and codes, its silver row, first and last day
    conn.execute(f"""
        insert into raw_products (chain_id, raw_string, description, barcode, chain_sku, silver_product_id, first_seen, last_seen)
        select %(c)s, a.raw_string, l.description, l.barcode, l.chain_sku, s.id, a.first_seen, a.last_seen
        from (select raw_string, min(observed_on)::date first_seen, max(observed_on)::date last_seen
              from price_observations where store_id in {stores} group by 1) a
        join (select distinct on (raw_string) raw_string, description, barcode, chain_sku
              from price_observations where store_id in {stores}
              order by raw_string, observed_on desc, store_id) l using (raw_string)
        left join silver_products s on s.chain_id = %(c)s and s.raw_string = a.raw_string""", p)
    conn.execute(f"""insert into store_days (store_no, day)
                     select distinct st.store_no, po.observed_on::date from price_observations po
                     join stores st on st.id = po.store_id where po.store_id in {stores}""", p)
    # every distinct price of a listing, once
    conn.execute(f"""
        insert into prices (raw_product_id, chain_id, {COLS})
        select distinct r.id, %(c)s::uuid, {", ".join("po." + v for v in VALUES)}
        from price_observations po join raw_products r on r.chain_id = %(c)s and r.raw_string = po.raw_string
        where po.store_id in {stores}""", p)
    # gaps and islands: a store's span of one price continues while the
    # listing is seen at that price on the store's next parsed day
    conn.execute(f"""
        with sd as (select store_no, day, row_number() over (partition by store_no order by day) idx
                    from store_days where store_no in (select store_no from stores where chain_id = %(c)s)),
        x as (select st.store_no, r.id raw_id, p.id price_id, sd.day, sd.idx
              from price_observations po
              join stores st on st.id = po.store_id
              join raw_products r on r.chain_id = %(c)s and r.raw_string = po.raw_string
              join prices p on p.raw_product_id = r.id and p.price = po.price and {SAME}
              join sd on sd.store_no = st.store_no and sd.day = po.observed_on::date
              where po.store_id in {stores}),
        y as (select *, case when lag(idx) over w = idx - 1 and lag(price_id) over w = price_id then 0 else 1 end brk
              from x window w as (partition by store_no, raw_id order by day)),
        z as (select *, sum(brk) over (partition by store_no, raw_id order by day) grp from y)
        insert into price_stores (price_id, store_no, first_seen, last_seen)
        select price_id, store_no, min(day), max(day) from z group by store_no, raw_id, grp, price_id""", p)


def verify(conn, chain_id: str) -> dict:
    stores = "(select id from stores where chain_id = %(c)s)"
    p = {"c": chain_id}
    key = f"store_id, raw_string, observed_on, {COLS}"
    old = f"select {key} from price_observations where store_id in {stores}"
    new = f"select {key} from price_observations_v where store_id in {stores}"
    out = {
        "old_rows": conn.execute(f"select count(*) from ({old}) a", p).fetchone()[0],
        "new_rows": conn.execute(f"select count(*) from ({new}) b", p).fetchone()[0],
        "missing": conn.execute(f"select count(*) from ({old} except all {new}) d", p).fetchone()[0],
        "extra": conn.execute(f"select count(*) from ({new} except all {old}) d", p).fetchone()[0],
        # the old per-row silver link against the listing's link
        "silver_diff": conn.execute(f"""
            select count(*) from price_observations po join raw_products r on r.chain_id = %(c)s and r.raw_string = po.raw_string
            where po.store_id in {stores} and po.silver_product_id is distinct from r.silver_product_id""", p).fetchone()[0],
        "prices": conn.execute("select count(*) from prices where chain_id = %(c)s", p).fetchone()[0],
        "spans": conn.execute("select count(*) from price_stores where price_id in (select id from prices where chain_id = %(c)s)",
                              p).fetchone()[0],
        "listings": conn.execute("select count(*) from raw_products where chain_id = %(c)s", p).fetchone()[0],
    }
    out["ok"] = out["old_rows"] == out["new_rows"] and out["missing"] == 0 and out["extra"] == 0
    return out


def sync_silver(conn) -> int:
    n = conn.execute("""update raw_products r set silver_product_id = s.id from silver_products s
                        where s.chain_id = r.chain_id and s.raw_string = r.raw_string
                          and r.silver_product_id is distinct from s.id""").rowcount
    conn.commit()
    return n


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--chains", help="comma-separated slugs (default: every chain with prices)")
    ap.add_argument("--verify-only", action="store_true")
    ap.add_argument("--sync-silver", action="store_true")
    ap.add_argument("--overwrite-from-old", action="store_true",
                    help="really replace the new tables' rows from the frozen price_observations")
    args = ap.parse_args()
    if not args.verify_only and not args.overwrite_from_old:
        raise SystemExit("parse.py writes the new tables now; filling from price_observations would lose newer data. "
                         "Use --verify-only, or --overwrite-from-old if that is really meant.")
    with db.connect() as conn:
        if args.sync_silver:
            print(f"{sync_silver(conn)} raw_products silver link(s) updated")
            return
        failed = []
        for cid, slug in chain_ids(conn, args.chains.split(",") if args.chains else None):
            t = time.perf_counter()
            if not args.verify_only:
                fill(conn, cid)
            v = verify(conn, cid)
            secs = time.perf_counter() - t
            print(f"{slug:12} {v['old_rows']:>10,} rows -> {v['prices']:>8,} prices, {v['spans']:>9,} store spans "
                  f"({100 * v['spans'] / max(v['old_rows'], 1):.1f}%), {v['listings']:>6,} listings; "
                  f"missing {v['missing']}, extra {v['extra']}, silver diff {v['silver_diff']}; "
                  f"{'OK' if v['ok'] else 'FAILED'} {secs:.0f}s", flush=True)
            if v["ok"]:
                conn.commit()
            else:
                conn.rollback()
                failed.append(slug)
        if failed:
            raise SystemExit(f"verification failed, rolled back: {', '.join(failed)}")


if __name__ == "__main__":
    main()
