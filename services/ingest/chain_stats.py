"""Per chain, department and day: how many products, how many on promotion,
the biggest discount, and a price index on identical products, into
chain_department_stats (the web home page's highlights; docs/homepage-highlights.md).

Price index: for each released gold product sold by 2+ chains that day, the
chain's median price across its stores over the product's median across
chains; the chain's index is the mean of those ratios (0.92 = 8% below the
market). Products whose chains' prices are more than MAX_SPREAD apart are
left out (usually a wrong merge or a per-piece vs per-kg listing). Below
MIN_OVERLAP compared products the index is NULL, so a chain can't win on a
handful of items. Only listings the app prices (silver legacy/checked) at
stores in the comparison, in-scope departments only.

Unconfirmed prices, into unconfirmed_prices first and left out of the index:
a chain's non-promotion price at most UNCONFIRMED_RATIO of the other chains'
median (2+ other chains) and listed at fewer than UNCONFIRMED_STORE_SHARE of
the chain's stores that listed it in the last 30 days (Stokomak's Skopsko at
73 at 4 of 10 stores against 105 everywhere: leftover stock or a stale
entry). The API keeps them off "cheapest", deals and highlights and shows
them with the store counts.

Gold chain prices, into gold_chain_prices in the same transaction: each
chain's median price per gold product that day (and the median regular price
of its live promotions, or the usual price where that old price wasn't really
charged: discount_check.py), split by second-class produce. The site's product,
deal and chain pages read this table instead of price_stores, so it must
match the API's old per-request query (landing.service.ts). A week is kept.
Each row also counts the chain's stores listing it, and chain_day_stores how
many of the chain's stores published a list that day ("at 23 of 40 stores").

    uv run chain_stats.py [--day YYYY-MM-DD]     # default today; replaces that day
    uv run chain_stats.py --prices-only          # only refill gold_chain_prices
"""

from __future__ import annotations

import argparse
import datetime as dt

import db
import discount_check
from categorize import out_of_scope_main_ids

MIN_OVERLAP = 30
MAX_SPREAD = 3.0
UNCONFIRMED_RATIO = 0.75
UNCONFIRMED_STORE_SHARE = 0.6
UNCONFIRMED_LOOKBACK_DAYS = 30

UNCONFIRMED_SQL = """
with base as (
  select r.chain_id, l.gold_product_id gid, ps.store_no, p.price,
         p.is_promo and (p.promo_end is null or p.promo_end::date >= %(day)s) promo,
         ps.first_seen <= %(day)s and ps.last_seen >= %(day)s today
  from price_stores ps
  join stores st on st.store_no = ps.store_no and not st.excluded_from_comparison
  join prices p on p.id = ps.price_id
  join raw_products r on r.id = p.raw_product_id and not r.short_dated and not r.reduced
  join silver_products s on s.id = r.silver_product_id and s.check_status in ('legacy', 'checked')
  join silver_products_gold_product l on l.silver_product_id = s.id
  join gold_products g on g.id = l.gold_product_id and g.status = 'released'
  where ps.last_seen >= %(day)s::date - %(lookback)s and ps.first_seen <= %(day)s and p.price > 0.2),
cur as (
  select chain_id, gid,
         percentile_cont(0.5) within group (order by price) filter (where today) price,
         coalesce(bool_or(today and promo), false) promo,
         count(distinct store_no) filter (where today) stores,
         count(distinct store_no) stores30
  from base group by 1, 2
  having bool_or(today)),
vs as (
  select c.chain_id, c.gid, c.price, c.promo, c.stores, c.stores30,
         percentile_cont(0.5) within group (order by o.price) others, count(*) n_others
  from cur c join cur o on o.gid = c.gid and o.chain_id <> c.chain_id
  group by 1, 2, 3, 4, 5, 6)
select chain_id, gid, round(price::numeric, 2), round(others::numeric, 2), stores, stores30
from vs
where not promo and n_others >= 2 and price <= %(ratio)s * others
  and stores < %(share)s * stores30
"""

SQL = """
with cur as (
  select r.chain_id, l.gold_product_id gid, coalesce(c.parent_id, c.id) dept,
         percentile_cont(0.5) within group (order by p.price) price,
         bool_or(p.is_promo and (p.promo_end is null or p.promo_end::date >= %(day)s)) promo,
         max(p.discount_pct) filter (where p.is_promo) disc
  from price_stores ps
  join stores st on st.store_no = ps.store_no and not st.excluded_from_comparison
  join prices p on p.id = ps.price_id
  join raw_products r on r.id = p.raw_product_id and not r.short_dated and not r.reduced
  join silver_products s on s.id = r.silver_product_id and s.check_status in ('legacy', 'checked')
  join silver_products_gold_product l on l.silver_product_id = s.id
  join gold_products g on g.id = l.gold_product_id and g.status = 'released'
  join categories c on c.id = g.category_id
  where ps.first_seen <= %(day)s and ps.last_seen >= %(day)s and p.price > 0.2
    and coalesce(c.parent_id, c.id) <> all(%(out)s::uuid[])
    and not exists (select 1 from unconfirmed_prices u where u.day = %(day)s
                    and u.chain_id = r.chain_id and u.gold_product_id = l.gold_product_id)
  group by 1, 2, 3),
mkt as (
  select gid, percentile_cont(0.5) within group (order by price) m
  from cur group by 1
  having count(*) >= 2 and max(price) <= %(spread)s * min(price))
select cur.chain_id, cur.dept, count(*) products, count(*) filter (where promo) promos,
       max(disc) filter (where promo) max_disc, count(mkt.gid) compared,
       avg(cur.price / mkt.m) filter (where mkt.gid is not null) idx
from cur left join mkt using (gid)
group by 1, 2
"""


GOLD_CHAIN_PRICES_KEEP_DAYS = 7

# second-class produce: a flagged listing (raw_products.second_class) on a Fruit & Vegetables
# gold product; its own labelled offer, never cheapest, out of the median, deals and hero.
# Short-dated and reduced stock (raw_products.short_dated / .reduced, any department) are
# split off the same way
GOLD_CHAIN_PRICES_SQL = """
insert into gold_chain_prices (day, chain_id, gold_product_id, second_class, short_dated, best_before,
                               reduced, price, regular, stores, price_low, price_high, grade)
select %(day)s, chain_id, gold_product_id, sc, short_dated, best_before, reduced, q[2], regular, stores, q[1], q[3], grade
from (
  select r.chain_id, l.gold_product_id,
         (r.second_class and coalesce(d.name_en = 'Fruit & Vegetables', false)) sc,
         r.short_dated, r.reduced,
         -- the month, when the listings all name the same one and it isn't over
         case when count(r.best_before) = count(*) and min(r.best_before) = max(r.best_before)
                   and min(r.best_before) >= date_trunc('month', %(day)s::date)
                then min(r.best_before) end best_before,
         -- median, 10th and 90th percentile in one sort
         percentile_cont(array[0.1, 0.5, 0.9]) within group (order by p.price) q,
         percentile_cont(0.5) within group (order by p.regular_price)
           filter (where p.is_promo and p.regular_price > p.price
                   and (p.promo_end is null or p.promo_end::date >= %(day)s::date)) regular,
         count(distinct ps.store_no) stores,
         -- the listings' grade when they all name the same one (produce only);
         -- a second-class row whose listings disagree is still grade 2
         case when coalesce(d.name_en = 'Fruit & Vegetables', false) then
           case when count(r.produce_grade) = count(*) and min(r.produce_grade) = max(r.produce_grade)
                  then min(r.produce_grade)
                when bool_or(r.second_class) then 2 end
         end grade
  from price_stores ps
  join stores st on st.store_no = ps.store_no and not st.excluded_from_comparison
  join prices p on p.id = ps.price_id
  join raw_products r on r.id = p.raw_product_id
  join silver_products s on s.id = r.silver_product_id and s.check_status in ('legacy', 'checked')
  join silver_products_gold_product l on l.silver_product_id = s.id
  join gold_products g on g.id = l.gold_product_id
  left join categories c on c.id = g.category_id
  left join categories d on d.id = coalesce(c.parent_id, c.id)
  where ps.first_seen <= %(day)s::date and ps.last_seen >= %(day)s::date and p.price > 0.2
  -- d.name_en: one per gold product, so no extra split
  group by r.chain_id, l.gold_product_id, sc, r.short_dated, r.reduced, d.name_en
) x
"""


# each chain's compared stores with a price list that day (any product): the
# "of N" beside gold_chain_prices.stores
CHAIN_DAY_STORES_SQL = """
insert into chain_day_stores (day, chain_id, stores)
select %(day)s, st.chain_id, count(distinct ps.store_no)
from price_stores ps
join stores st on st.store_no = ps.store_no and not st.excluded_from_comparison
where ps.first_seen <= %(day)s::date and ps.last_seen >= %(day)s::date
group by 2
"""


# A chain whose list for the day isn't parsed yet (Tinex's ~12 h download, a
# chain still downloading at the 17:00 fallback, a failed parse) would have no
# rows that day and show on the site with no prices. It keeps its latest
# earlier day's rows instead, at most this many days old, until its list lands
# and the next refresh replaces them.
CARRY_DAYS = 3

# the enabled chains with no gold_chain_prices of their own on the day, and
# their latest earlier day within CARRY_DAYS. A carried day counts too, on
# purpose (user, 2026-12-26): while a chain's list stays down its last prices
# stay on the site, which dates them once the list is over 3 days old
CARRY_FROM_SQL = """
select t.chain_id, max(t.day) from gold_chain_prices t join chains c on c.id = t.chain_id and c.enabled
where t.day < %(day)s::date and t.day >= %(day)s::date - %(carry)s
  and not exists (select 1 from gold_chain_prices x where x.day = %(day)s::date and x.chain_id = t.chain_id)
group by 1
"""


def carry_forward(cur, day: dt.date, carried: dict, table: str, columns: str) -> None:
    """Copy each carried chain's rows of `table` from its earlier day to `day`
    (`carried`: chain id -> that day)."""
    for chain_id, from_day in carried.items():
        cur.execute(f"""delete from {table} where day = %s and chain_id = %s""", (day, chain_id))
        cur.execute(f"""insert into {table} (day, chain_id, {columns})
                        select %s, chain_id, {columns} from {table}
                        where chain_id = %s and day = %s""", (day, chain_id, from_day))


def fill_gold_chain_prices(cur, day: dt.date) -> tuple[int, dict]:
    """Replace the day's gold_chain_prices and chain_day_stores and drop days
    older than a week; a chain not parsed that day keeps its latest earlier
    rows (`carry_forward`). Returns how many gold_chain_prices rows, and the
    carried chains (chain id -> the day their rows came from)."""
    # read first: it takes half a minute, and the delete locks the day's rows
    usual = discount_check.find(cur, day)
    cur.execute('delete from gold_chain_prices where day = %s or day < %s::date - %s',
                (day, day, GOLD_CHAIN_PRICES_KEEP_DAYS))
    cur.execute(GOLD_CHAIN_PRICES_SQL, {'day': day})
    n = cur.rowcount
    print(f'{day}: {discount_check.apply(cur, day, usual)} promotion(s) set against the usual price')
    cur.execute(CARRY_FROM_SQL, {'day': day, 'carry': CARRY_DAYS})
    carried = dict(cur.fetchall())
    carry_forward(cur, day, carried, 'gold_chain_prices',
                  'gold_product_id, second_class, short_dated, best_before, reduced, price, regular, stores, '
                  'price_low, price_high, grade, claimed_regular, usual, usual_until')
    if carried:
        cur.execute('select count(*) from gold_chain_prices where day = %s and chain_id = any(%s)',
                    (day, list(carried)))
        n += cur.fetchone()[0]
        cur.execute('select id, slug from chains where id = any(%s)', (list(carried),))
        slugs = dict(cur.fetchall())
        print(f'{day}: not parsed yet, kept earlier prices: '
              + ', '.join(f'{slugs[c]} ({d})' for c, d in sorted(carried.items(), key=lambda x: slugs[x[0]])))
    cur.execute('delete from chain_day_stores where day = %s or day < %s::date - %s',
                (day, day, GOLD_CHAIN_PRICES_KEEP_DAYS))
    cur.execute(CHAIN_DAY_STORES_SQL, {'day': day})
    carry_forward(cur, day, carried, 'chain_day_stores', 'stores')
    # fresh statistics: without them the API's window queries over this table
    # get nested-loop plans that run for minutes
    cur.execute('analyze gold_chain_prices')
    return n, carried


def flag_unconfirmed(cur, day: dt.date) -> int:
    """Replace the day's unconfirmed_prices; returns how many."""
    cur.execute(UNCONFIRMED_SQL, {'day': day, 'lookback': UNCONFIRMED_LOOKBACK_DAYS,
                                  'ratio': UNCONFIRMED_RATIO, 'share': UNCONFIRMED_STORE_SHARE})
    rows = cur.fetchall()
    cur.execute('delete from unconfirmed_prices where day = %s', (day,))
    cur.executemany(
        """insert into unconfirmed_prices (day, chain_id, gold_product_id, price, market_price,
               stores, stores_30d) values (%s, %s, %s, %s, %s, %s, %s)""",
        [(day, *r) for r in rows])
    return len(rows)


def run(day: dt.date, prices_only: bool = False) -> int:
    with db.connect() as conn, conn.cursor() as cur:
        prices, carried = fill_gold_chain_prices(cur, day)
        print(f'{day}: {prices} gold chain price(s)')
        if prices_only:
            conn.commit()
            return prices
        unconfirmed = flag_unconfirmed(cur, day)
        carry_forward(cur, day, carried, 'unconfirmed_prices',
                      'gold_product_id, price, market_price, stores, stores_30d')
        print(f'{day}: {unconfirmed} unconfirmed chain price(s)')
        out = [str(i) for i in out_of_scope_main_ids(cur)]
        cur.execute(SQL, {'day': day, 'out': out, 'spread': MAX_SPREAD})
        rows = cur.fetchall()
        cur.execute('delete from chain_department_stats where day = %s', (day,))
        cur.executemany(
            """insert into chain_department_stats (day, chain_id, department_id, products, promos,
                   max_discount_pct, products_compared, price_index)
               values (%s, %s, %s, %s, %s, %s, %s, %s)""",
            [(day, chain, dept, n, promos, disc, compared,
              round(idx, 3) if idx is not None and compared >= MIN_OVERLAP else None)
             for chain, dept, n, promos, disc, compared, idx in rows])
        carry_forward(cur, day, carried, 'chain_department_stats',
                      'department_id, products, promos, max_discount_pct, products_compared, price_index')
        conn.commit()
        with_index = sum(1 for r in rows if r[6] is not None and r[5] >= MIN_OVERLAP)
        print(f'{day}: {len(rows)} chain/department rows, {with_index} with a price index')
        return len(rows)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--day', type=dt.date.fromisoformat, default=dt.date.today())
    ap.add_argument('--prices-only', action='store_true', help='only refill gold_chain_prices')
    args = ap.parse_args()
    run(args.day, args.prices_only)


if __name__ == '__main__':
    main()
