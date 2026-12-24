import { sql } from 'drizzle-orm';
import type { TDrizzleDB } from '../database/drizzle.provider.js';

// Always reprice the same quantities, including ticked items, on both dates.
// A missing price invalidates that day's total, never substitute zero.
export const basketPrices = async (
  db: TDrizzleDB,
  day: string,
  owner?: { userId: string; listId: string },
  includeWeb = false,
) => {
  const rows = await db.execute<{
    id: string;
    user_id: string;
    weekly: boolean;
    locale: string;
    token: string | null;
    current: number | null;
    previous: number | null;
    missing: number;
    prior_missing: number;
    lines: { id: string; qty: number }[];
  }>(sql`
    with baskets as (
      select l.id, l.user_id, l.weekly_savings, u.push_locale, u.push_token, resolve_list_items(l.items) as items
      from shopping_lists l join app_users u on u.id=l.user_id
      where ${
        owner
          ? sql`l.id=${owner.listId} and l.user_id=${owner.userId}`
          : sql`l.weekly_savings and (u.push_token is not null or ${includeWeb})`
      }
    )
    select b.id, b.user_id, b.weekly_savings as weekly, b.push_locale as locale, b.push_token as token,
      totals.* from baskets b cross join lateral (
      select jsonb_agg(jsonb_build_object('id', line->>'id', 'qty', line->'qty')) as lines,
        count(*) filter(where now_price is null)::int as missing,
        count(*) filter(where old_price is null)::int as prior_missing,
        case when count(now_price)=count(*) then round(sum(now_price::numeric * (line->>'qty')::numeric),2)::float8 end as current,
        case when count(old_price)=count(*) then round(sum(old_price::numeric * (line->>'qty')::numeric),2)::float8 end as previous
      from jsonb_array_elements(b.items) line cross join lateral (
        select min(g.price) filter(where g.day=${day}::date) as now_price,
               min(g.price) filter(where g.day=${day}::date-7) as old_price
        from gold_chain_prices g join chains c on c.id=g.chain_id and c.enabled
        join gold_products gp on gp.id=g.gold_product_id and gp.status='released'
        where g.gold_product_id=(line->>'id')::uuid and g.day in (${day}::date,${day}::date-7)
          and not g.second_class and not g.short_dated and not g.reduced and not exists (select 1 from unconfirmed_prices p
            where p.day=g.day and p.chain_id=g.chain_id and p.gold_product_id=g.gold_product_id)
      ) prices
    ) totals
    order by b.id
  `);
  return [...rows];
};
