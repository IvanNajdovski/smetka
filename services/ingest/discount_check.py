"""Discounts that aren't what they say: a promotion set against the ordinary
price the same store charged for the same listing just before it.

Some promotions name an old price the shop hardly ever charged (57 den, raised
to 67 for a week, then "59, was 67"). For every listing on promotion that day:

- the usual price is the store's median ordinary (not promotion) price over
  the WINDOW_DAYS up to its last ordinary day, on at least MIN_DAYS of them;
- it stays quiet when the store did charge the old price it names for
  HONEST_DAYS of the last HONEST_LOOKBACK: then the discount is real;
- an "ordinary" price the store had already marked as a promotion before is
  that promotion going on with its mark missing, not an ordinary price;
- at least half the listing's promotion stores must be judged, and agree.

chain_stats.py calls `find()` before it writes the day and `apply()` after:
gold_chain_prices.regular becomes the usual price (none when the promotion is
no cheaper), so every badge, list, ranking and notification follows, and
claimed_regular / usual / usual_until keep what the shop said and what it
charged. The apps say "not a real discount" and the price before.

    uv run discount_check.py [--day YYYY-MM-DD]     # read-only: prints what it would mark
"""

from __future__ import annotations

import argparse
import collections
import datetime as dt
import statistics

import db

WINDOW_DAYS = 30
MIN_DAYS = 15
HONEST_DAYS = 15
HONEST_LOOKBACK = 120
# a promotion running longer than this says little about the price before it
MAX_PROMO_DAYS = 90
SPANS_LOOKBACK = 150
# the shop's percentage must be this many points above the real one
MIN_GAP_POINTS = 5
BATCH = 500
# lists that don't mark promotions reliably: dm's showed sale prices as
# ordinary ones for weeks (3-20 December 2026)
SKIP_CHAINS = ('dm', 'dm_mk')

LISTINGS_SQL = """
select distinct r.id::text, r.chain_id::text, l.gold_product_id::text
from price_stores ps
join prices p on p.id = ps.price_id and p.is_promo and p.price > 0.2 and p.regular_price > p.price
  and (p.promo_end is null or p.promo_end::date >= %(day)s)
join raw_products r on r.id = p.raw_product_id and not r.short_dated and not r.reduced and not r.second_class
join chains ch on ch.id = r.chain_id and ch.slug <> all(%(skip)s)
join silver_products s on s.id = r.silver_product_id and s.check_status in ('legacy', 'checked')
join silver_products_gold_product l on l.silver_product_id = s.id
join gold_products g on g.id = l.gold_product_id and g.status = 'released'
left join categories c on c.id = g.category_id
left join categories d on d.id = coalesce(c.parent_id, c.id)
where ps.first_seen <= %(day)s and ps.last_seen >= %(day)s
  -- fresh produce changes price with the season
  and d.name_en is distinct from 'Fruit & Vegetables'
"""

SPANS_SQL = """
select p.raw_product_id::text, ps.store_no, p.price::float8, p.regular_price::float8, p.is_promo, ps.first_seen, ps.last_seen
from prices p
join price_stores ps on ps.price_id = p.id and ps.last_seen >= %(day)s::date - %(back)s and ps.first_seen <= %(day)s
join stores st on st.store_no = ps.store_no and not st.excluded_from_comparison
where p.raw_product_id = any(%(ids)s::uuid[]) and p.price > 0.2
"""

Span = collections.namedtuple('Span', 'price regular promo first last')
Usual = collections.namedtuple('Usual', 'price until')
ONE_DAY = dt.timedelta(days=1)


def _days(first: dt.date, last: dt.date):
    while first <= last:
        yield first
        first += ONE_DAY


def judge_store(spans: list[Span], day: dt.date) -> tuple[bool, Usual | None]:
    """One listing at one store: whether it could be judged, and its usual
    price when the old price its promotion names isn't one it charged."""
    today = [s for s in spans if s.first <= day <= s.last]
    promos = [s for s in today if s.promo and s.regular and s.regular > s.price]
    if not promos or len(promos) != len(today):
        return False, None
    claimed = max(s.regular for s in promos)
    # a price first marked as a promotion, then listed without the mark
    marked = [s for s in spans if s.promo and s.regular and s.regular > s.price]
    ordinary = [s for s in spans if not s.promo
                and not any(m.price == s.price and m.first < s.first for m in marked)]
    if not ordinary:
        return False, None
    end = min(max(s.last for s in ordinary), day)
    if end < day - dt.timedelta(days=MAX_PROMO_DAYS):
        return False, None
    start = end - dt.timedelta(days=WINDOW_DAYS - 1)
    prices: dict[dt.date, float] = {}
    charged: set[dt.date] = set()
    for s in sorted(ordinary, key=lambda s: s.first):
        for d in _days(max(s.first, start), min(s.last, end)):
            prices[d] = s.price
        if s.price >= claimed * 0.99:
            charged.update(_days(max(s.first, day - dt.timedelta(days=HONEST_LOOKBACK)), min(s.last, day)))
    if len(prices) < MIN_DAYS:
        return False, None
    if len(charged) >= HONEST_DAYS:
        return True, None
    usual = statistics.median_low(prices.values())
    if usual >= claimed * 0.99:
        return True, None
    return True, Usual(usual, max(d for d, p in prices.items() if p <= usual))


def judge_listing(stores: dict[str, list[Span]], day: dt.date) -> Usual | None:
    """One listing over its promotion stores: at least half must be judged,
    and more than half of those agree."""
    on_promo = [s for s in stores.values() if any(x.promo and x.first <= day <= x.last for x in s)]
    verdicts = [v for judged, v in (judge_store(s, day) for s in on_promo) if judged]
    found = [v for v in verdicts if v]
    if not found or len(verdicts) * 2 < len(on_promo) or len(found) * 2 <= len(verdicts):
        return None
    price = statistics.median_low(v.price for v in found)
    until = collections.Counter(v.until for v in found if v.price == price).most_common(1)[0][0]
    return Usual(price, until)


def merge_listings(verdicts: list[Usual | None]) -> Usual | None:
    """A product's listings at one chain: every one on promotion must agree;
    the highest usual price is the one kindest to the shop."""
    return None if not verdicts or None in verdicts else max(verdicts, key=lambda v: v.price)


def find(cur, day: dt.date) -> dict[tuple[str, str], Usual]:
    """(chain, gold product) -> its usual price, where the promotion's own old price isn't it."""
    cur.execute(LISTINGS_SQL, {'day': day, 'skip': list(SKIP_CHAINS)})
    listings = {raw: (chain, gold) for raw, chain, gold in cur.fetchall()}
    ids = sorted(listings)
    by_product: dict[tuple[str, str], list[Usual | None]] = collections.defaultdict(list)
    for i in range(0, len(ids), BATCH):
        cur.execute(SPANS_SQL, {'ids': ids[i:i + BATCH], 'day': day, 'back': SPANS_LOOKBACK})
        spans: dict[str, dict[str, list[Span]]] = collections.defaultdict(lambda: collections.defaultdict(list))
        for raw, store, price, regular, promo, first, last in cur.fetchall():
            spans[raw][store].append(Span(price, regular, promo, first, last))
        for raw, stores in spans.items():
            by_product[listings[raw]].append(judge_listing(stores, day))
    return {k: v for k, verdicts in by_product.items() if (v := merge_listings(verdicts))}


def corrected(price: float, claimed: float, usual: float) -> tuple[bool, float | None]:
    """Whether to mark a price, and the old price to show: none when the
    promotion is no cheaper than usual."""
    if price >= usual:
        return True, None
    gap = 100 * (price / usual - price / claimed)
    return gap >= MIN_GAP_POINTS, usual


def apply(cur, day: dt.date, found: dict[tuple[str, str], Usual]) -> int:
    """Correct the day's gold_chain_prices. Returns how many rows."""
    n = 0
    for (chain, gold), usual in found.items():
        cur.execute("""select price, regular from gold_chain_prices
                       where day = %s and chain_id = %s and gold_product_id = %s and regular > price
                         and claimed_regular is null and not second_class and not short_dated and not reduced""",
                    (day, chain, gold))
        row = cur.fetchone()
        if not row:
            continue
        price, claimed = map(float, row)
        marked, regular = corrected(price, claimed, usual.price)
        if not marked:
            continue
        cur.execute("""update gold_chain_prices
                       set regular = %s, claimed_regular = %s, usual = %s, usual_until = %s
                       where day = %s and chain_id = %s and gold_product_id = %s
                         and not second_class and not short_dated and not reduced""",
                    (regular, claimed, usual.price, usual.until, day, chain, gold))
        n += cur.rowcount
    return n


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--day', type=dt.date.fromisoformat, default=dt.date.today())
    args = ap.parse_args()
    with db.connect() as conn, conn.cursor() as cur:
        cur.execute('set transaction read only')
        found = find(cur, args.day)
        cur.execute("""select t.chain_id::text, t.gold_product_id::text, c.name, g.canonical_name, t.price, t.regular
                       from gold_chain_prices t join chains c on c.id = t.chain_id join gold_products g on g.id = t.gold_product_id
                       where t.day = %s and t.regular > t.price and not t.second_class and not t.short_dated and not t.reduced
                       order by 3, 4""", (args.day,))
        n = 0
        for chain, gold, chain_name, name, price, claimed in cur.fetchall():
            usual = found.get((chain, gold))
            marked, regular = corrected(float(price), float(claimed), usual.price) if usual else (False, None)
            if marked:
                n += 1
                print(f'{"not cheaper" if regular is None else "smaller":<12}{chain_name}\t{name}\t'
                      f'usual {usual.price:g} until {usual.until}\tshop says {claimed:g}\tnow {price:g}')
        print(f'{n} of {len(found)} product(s)')


if __name__ == '__main__':
    main()
