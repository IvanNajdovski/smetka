"""Writes one chain's parsed day into the price tables (docs/price-storage.md):
raw_products (one row per listing), prices (one row per distinct price of a
listing), price_stores (one row per unchanged period of a price at a store)
and store_days (every store file read).

A span means the store listed that price on every one of its parsed days
from first_seen to last_seen; a day the listing was missing from the store's
file ends it (user decision 2026-11-01). Writing day D for a store:

- D after the store's last parsed day (the daily case): a span of the same
  price that ended on the store's previous parsed day is extended to D;
  everything else starts a span [D, D].
- D re-parsed, or parsed out of order (a backfill): the spans around D are
  expanded back into days, D's rows replace the old ones, and the runs are
  rebuilt, so the result is the same as parsing every day in order.
"""
from datetime import date

# raw_products r was listed at a store that counts for comparison. Listings
# only ever seen at excluded stores (Vero's Џамбо: toys, decor, household;
# stores.excluded_from_comparison, migration 0048) get no silver
# (user decision 2026-11-03); they get it once a regular store lists them.
SOLD_AT_COMPARED_STORE = """exists (select 1 from prices pp_c
    join price_stores ps_c on ps_c.price_id = pp_c.id
    join stores st_c on st_c.store_no = ps_c.store_no and not st_c.excluded_from_comparison
    where pp_c.raw_product_id = r.id)"""

VALUES = ["price", "unit_price", "regular_price", "discount_pct", "is_promo", "promo_start", "promo_end", "in_stock"]
COLS = ", ".join(VALUES)
ROW_COLUMNS = ["store_id", "raw_string", *VALUES, "description", "barcode", "chain_sku"]

_CREATE_DAY_SQL = """
create temporary table if not exists price_day (
    store_id uuid not null,
    raw_string varchar(400) not null,
    price numeric(10,2) not null,
    unit_price numeric(10,2),
    regular_price numeric(10,2),
    discount_pct numeric(5,2),
    is_promo boolean not null,
    promo_start timestamptz,
    promo_end timestamptz,
    in_stock boolean not null,
    description varchar(200),
    barcode varchar(20),
    chain_sku varchar(60)
)
"""


def write_chain_day(conn, chain_id: str, day: date, rows: list[dict], parsed_store_ids: set[str]) -> dict:
    """Writes one chain's day. `rows` are the parser's rows (one per store
    and raw_string, keys ROW_COLUMNS); `parsed_store_ids` are the stores whose
    file was read, even an empty one. Doesn't commit. Returns counts."""
    p = {"c": chain_id, "d": day}
    conn.execute(_CREATE_DAY_SQL)
    conn.execute("truncate price_day")
    with conn.cursor().copy(f"copy price_day ({', '.join(ROW_COLUMNS)}) from stdin") as copy:
        for r in rows:
            copy.write_row([r.get(c) for c in ROW_COLUMNS])

    # listings: first/last seen, the latest day's description and codes, the silver link
    conn.execute("""
        insert into raw_products (chain_id, raw_string, description, barcode, chain_sku, silver_product_id, first_seen, last_seen,
                                  ingest_run_id)
        select distinct on (d.raw_string) %(c)s, d.raw_string, d.description, d.barcode, d.chain_sku, sp.id, %(d)s, %(d)s,
               nullif(current_setting('smetka.ingest_run_id', true), '')::uuid
        from price_day d left join silver_products sp on sp.chain_id = %(c)s and sp.raw_string = d.raw_string
        order by d.raw_string, d.store_id
        on conflict (chain_id, raw_string) do update set
            description = case when excluded.last_seen >= raw_products.last_seen then excluded.description else raw_products.description end,
            barcode = case when excluded.last_seen >= raw_products.last_seen then excluded.barcode else raw_products.barcode end,
            chain_sku = case when excluded.last_seen >= raw_products.last_seen then excluded.chain_sku else raw_products.chain_sku end,
            silver_product_id = coalesce(raw_products.silver_product_id, excluded.silver_product_id),
            first_seen = least(raw_products.first_seen, excluded.first_seen),
            last_seen = greatest(raw_products.last_seen, excluded.last_seen)""", p)
    new_prices = conn.execute(f"""
        insert into prices (raw_product_id, chain_id, {COLS})
        select distinct r.id, %(c)s::uuid, {", ".join("d." + v for v in VALUES)}
        from price_day d join raw_products r on r.chain_id = %(c)s and r.raw_string = d.raw_string
        on conflict do nothing""", p).rowcount

    # the day's (store, price) pairs
    conn.execute("create temporary table if not exists price_day_links (store_no integer not null, price_id integer not null)")
    conn.execute("truncate price_day_links")
    same = " and ".join(f"pp.{v} is not distinct from d.{v}" for v in VALUES)
    conn.execute(f"""
        insert into price_day_links
        select st.store_no, pp.id from price_day d
        join stores st on st.id = d.store_id
        join raw_products r on r.chain_id = %(c)s and r.raw_string = d.raw_string
        join prices pp on pp.raw_product_id = r.id and pp.price = d.price and {same}""", p)

    # stores read today: appended (D after every earlier day of the store) or rebuilt
    store_nos = [r[0] for r in conn.execute("select store_no from stores where id = any(%s::uuid[])", (list(parsed_store_ids),))]
    later = {r[0] for r in conn.execute(
        "select distinct store_no from store_days where store_no = any(%s) and day >= %s", (store_nos, day))}
    append = [s for s in store_nos if s not in later]
    rebuild = [s for s in store_nos if s in later]
    conn.execute("insert into store_days (store_no, day) select unnest(%s::int[]), %s on conflict do nothing", (store_nos, day))

    extended = inserted = 0
    if append:
        a = {"s": append, "d": day}
        prev = "(select max(sd.day) from store_days sd where sd.store_no = l.store_no and sd.day < %(d)s)"
        extended = conn.execute(f"""
            update price_stores l set last_seen = %(d)s from price_day_links k
            where l.store_no = k.store_no and l.price_id = k.price_id and l.store_no = any(%(s)s)
              and l.last_seen = {prev}""", a).rowcount
        # `offset 0` keeps the check a per-row lookup on the primary key. As an
        # anti join the planner trusts stale stats: no row has last_seen = D
        # yet (the update above just set hundreds of thousands), so it picks a
        # nested loop over all of them per link. Spar on 2026-11-28 ran 3+ hours
        # on that plan; the lookup takes ~11 s.
        inserted = conn.execute("""
            insert into price_stores (price_id, store_no, first_seen, last_seen)
            select k.price_id, k.store_no, %(d)s, %(d)s from price_day_links k
            where k.store_no = any(%(s)s)
              and not exists (select 1 from price_stores l where l.price_id = k.price_id and l.store_no = k.store_no
                              and l.last_seen = %(d)s offset 0)""",
            a).rowcount
    if rebuild:
        inserted += _rebuild_around(conn, rebuild, day)
    return {"rows": len(rows), "new_prices": new_prices, "extended": extended, "inserted": inserted,
            "stores_appended": len(append), "stores_rebuilt": len(rebuild)}


def _rebuild_around(conn, store_nos: list[int], day: date) -> int:
    """Rebuilds the spans of these stores that touch `day` or its
    neighbouring parsed days, from their days plus today's rows."""
    p = {"s": store_nos, "d": day}
    # spans overlapping [previous parsed day, next parsed day] of each store
    conn.execute("drop table if exists touched; drop table if exists touched_days")
    conn.execute("""
        create temporary table touched as
        select l.ctid as row_id, l.price_id, l.store_no, l.first_seen, l.last_seen
        from price_stores l
        join lateral (select coalesce(max(day) filter (where day < %(d)s), %(d)s) as lo,
                             coalesce(min(day) filter (where day > %(d)s), %(d)s) as hi
                      from store_days where store_no = l.store_no) w on true
        where l.store_no = any(%(s)s) and l.first_seen <= w.hi and l.last_seen >= w.lo""", p)
    # their days (day D's old rows dropped), plus D's rows from today's file
    conn.execute("""
        create temporary table touched_days as
        select t.store_no, t.price_id, sd.day from touched t
        join store_days sd on sd.store_no = t.store_no and sd.day between t.first_seen and t.last_seen and sd.day <> %(d)s
        union
        select k.store_no, k.price_id, %(d)s::date from price_day_links k where k.store_no = any(%(s)s)""", p)
    conn.execute("delete from price_stores l using touched t where l.ctid = t.row_id")
    # runs of one price on consecutive parsed days of the store
    return conn.execute("""
        with x as (
            select td.store_no, td.price_id, pp.raw_product_id, td.day,
                   (select count(*) from store_days sd where sd.store_no = td.store_no and sd.day <= td.day) as idx
            from touched_days td join prices pp on pp.id = td.price_id),
        y as (select *, case when lag(idx) over w = idx - 1 and lag(price_id) over w = price_id then 0 else 1 end as brk
              from x window w as (partition by store_no, raw_product_id order by day)),
        z as (select *, sum(brk) over (partition by store_no, raw_product_id order by day) as grp from y)
        insert into price_stores (price_id, store_no, first_seen, last_seen)
        select price_id, store_no, min(day), max(day) from z group by store_no, raw_product_id, grp, price_id""").rowcount
