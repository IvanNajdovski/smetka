"""Each chain's median price per gold product over time, into
gold_price_history: one row per run of days at the same price. The API's price
checks read it ("lowest in 3 months", "highest since August 2026"), because the
same days from price_stores take seconds for a page of products.

Two sources, by the same rules as gold_chain_prices (chain_stats.py):
- a product new here, or whose listings joined or left it since its last fill
  (silver_products_gold_product's created_at / moved_at), is rebuilt from the
  price_stores spans, from the first archived day to the day before the newest;
- every night the days after that come from gold_chain_prices, which keeps a
  week, so a night that failed is made up for by the next one.

Ordinary prices only: no second-class, short-dated, reduced or unconfirmed ones.

    uv run price_history.py          # nightly: rebuilds for at most BUDGET_MINUTES
    uv run price_history.py --all    # until nothing is left (the first fill); resumable
"""

from __future__ import annotations

import argparse
import datetime as dt
import time

import db

# the archive's first day; the API's PRICE_HISTORY_START
HISTORY_START = '2026-08-28'
BATCH = 300
BUDGET_MINUTES = 30
ONE_DAY = dt.timedelta(days=1)

DUE_SQL = """
with changed as (
  select gold_product_id id, max(greatest(created_at, moved_at)) at
  from silver_products_gold_product group by 1
  union all
  select previous_gold_product_id, max(moved_at)
  from silver_products_gold_product where previous_gold_product_id is not null group by 1)
select g.id from gold_products g
left join gold_price_history_fills f on f.gold_product_id = g.id
left join (select id, max(at) at from changed group by 1) c on c.id = g.id
where g.status = 'released' and (f.gold_product_id is null or c.at > f.filled_at)
order by f.filled_at nulls first, g.id
"""

# `day - row_number()` is the same for a run of consecutive days at one price
REBUILD_SQL = """
with product as (
  select g.id, coalesce(d.name_en = 'Fruit & Vegetables', false) produce
  from gold_products g
  left join categories c on c.id = g.category_id
  left join categories d on d.id = coalesce(c.parent_id, c.id)
  where g.id = any(%(ids)s::uuid[])),
days as (
  select %(start)s::date + n as day from generate_series(0, %(through)s::date - %(start)s::date) n),
daily as (
  select product.id gid, r.chain_id, days.day,
         round((percentile_cont(0.5) within group (order by p.price))::numeric, 2) price
  from product
  join silver_products_gold_product l on l.gold_product_id = product.id
  join silver_products s on s.id = l.silver_product_id and s.check_status in ('legacy', 'checked')
  join raw_products r on r.silver_product_id = s.id and not r.short_dated and not r.reduced
    and not (r.second_class and product.produce)
  join prices p on p.raw_product_id = r.id and p.price > 0.2
  join price_stores ps on ps.price_id = p.id
  join stores st on st.store_no = ps.store_no and not st.excluded_from_comparison
  join days on days.day between ps.first_seen and ps.last_seen
  group by 1, 2, 3),
runs as (
  select *, day - (row_number() over (partition by gid, chain_id, price order by day))::int run
  from daily d
  where not exists (select 1 from unconfirmed_prices u
                    where u.day = d.day and u.chain_id = d.chain_id and u.gold_product_id = d.gid))
insert into gold_price_history (gold_product_id, chain_id, price, first_day, last_day)
select gid, chain_id, price, min(day), max(day) from runs group by gid, chain_id, price, run
"""

# the kept days after each product's fill, replaced whole: a day refreshed
# again (a chain's list landing late) changes its prices
KEPT_SQL = """
create temp table kept on commit drop as
with days as (
  select cp.gold_product_id gid, cp.chain_id, cp.day, round(cp.price::numeric, 2) price
  from gold_chain_prices cp
  join gold_price_history_fills f on f.gold_product_id = cp.gold_product_id and cp.day > f.filled_through
  where not cp.second_class and not cp.short_dated and not cp.reduced
    and not exists (select 1 from unconfirmed_prices u
                    where u.day = cp.day and u.chain_id = cp.chain_id and u.gold_product_id = cp.gold_product_id)),
runs as (
  select *, day - (row_number() over (partition by gid, chain_id, price order by day))::int run from days)
select gid, chain_id, price, min(day) first_day, max(day) last_day from runs group by gid, chain_id, price, run
"""


def newest_day(cur):
    cur.execute('select max(day) from gold_chain_prices')
    return cur.fetchone()[0]


def due(cur) -> list[str]:
    """The released products to rebuild, never filled first."""
    cur.execute(DUE_SQL)
    return [str(r[0]) for r in cur.fetchall()]


def rebuild(cur, ids: list[str], newest) -> None:
    """The products' history from the store prices, up to the day before
    `newest`: that one is still being filled in, so append() takes it."""
    cur.execute('delete from gold_price_history where gold_product_id = any(%s::uuid[])', (ids,))
    cur.execute(REBUILD_SQL, {'ids': ids, 'start': HISTORY_START, 'through': newest - ONE_DAY})
    cur.execute("""insert into gold_price_history_fills (gold_product_id, filled_through, filled_at)
                   select id, %s, now() from unnest(%s::uuid[]) id
                   on conflict (gold_product_id) do update
                   set filled_through = excluded.filled_through, filled_at = excluded.filled_at""",
                (newest - ONE_DAY, ids))


def append(cur) -> int:
    """The days gold_chain_prices keeps, after each product's fill. Returns the rows added."""
    cur.execute(KEPT_SQL)
    cur.execute('create index on kept (gid, chain_id, first_day)')
    cur.execute('analyze kept')
    # cut the history back to the day before the kept ones, per product
    cur.execute("""
        create temp table cut on commit drop as
        select f.gold_product_id gid, greatest(f.filled_through + 1, k.day) from_day
        from gold_price_history_fills f, (select min(day) as day from gold_chain_prices) k
        where k.day is not null""")
    cur.execute("""delete from gold_price_history h using cut
                   where h.gold_product_id = cut.gid and h.last_day >= cut.from_day and h.first_day >= cut.from_day""")
    cur.execute("""update gold_price_history h set last_day = cut.from_day - 1 from cut
                   where h.gold_product_id = cut.gid and h.last_day >= cut.from_day""")
    # a run that goes on from the day before the cut is made longer, the rest are new
    cur.execute("""update gold_price_history h set last_day = k.last_day from kept k
                   where h.gold_product_id = k.gid and h.chain_id = k.chain_id
                     and h.last_day = k.first_day - 1 and round(h.price::numeric, 2) = k.price""")
    cur.execute("""insert into gold_price_history (gold_product_id, chain_id, price, first_day, last_day)
                   select k.gid, k.chain_id, k.price, k.first_day, k.last_day from kept k
                   where not exists (select 1 from gold_price_history h
                                     where h.gold_product_id = k.gid and h.chain_id = k.chain_id
                                       and h.first_day <= k.first_day and h.last_day >= k.last_day)""")
    return cur.rowcount


def run(everything: bool = False) -> None:
    started = time.monotonic()
    with db.connect() as conn, conn.cursor() as cur:
        newest = newest_day(cur)
        if newest is None:
            print('no gold_chain_prices yet')
            return
        ids = due(cur)
        conn.commit()
        print(f'{len(ids)} product(s) to rebuild')
        done = 0
        for i in range(0, len(ids), BATCH):
            if not everything and time.monotonic() - started > BUDGET_MINUTES * 60:
                print(f'{len(ids) - done} left for the next night')
                break
            part = ids[i:i + BATCH]
            rebuild(cur, part, newest)
            conn.commit()
            done += len(part)
            if (i // BATCH) % 20 == 19:
                print(f'{done}/{len(ids)} rebuilt, {time.monotonic() - started:.0f} s', flush=True)
        added = append(cur)
        conn.commit()
        cur.execute('analyze gold_price_history')
        conn.commit()
        print(f'{done} rebuilt, {added} row(s) added up to {newest}, {time.monotonic() - started:.0f} s')


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--all', action='store_true', help='rebuild until nothing is left (the first fill)')
    run(ap.parse_args().all)


if __name__ == '__main__':
    main()
