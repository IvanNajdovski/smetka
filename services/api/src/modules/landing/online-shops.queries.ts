import { sql } from 'drizzle-orm';

import type { IOnlineOffer, IOnlineShop } from '@smetka/shared-types';

import type { TDrizzleDB } from '../database/drizzle.provider.js';

/** a web shop's price is shown for this many days after it was read */
export const ONLINE_PRICE_DAYS = 3;

type TShopRow = {
  shop_url: string;
  free_delivery_from: number | null;
  delivery_fee: number | null;
  min_order: number | null;
  delivery_days_min: number | null;
  delivery_days_max: number | null;
  terms_url: string | null;
};

const SHOP_COLUMNS = sql`s.url as shop_url, s.free_delivery_from, s.delivery_fee, s.min_order, s.delivery_days_min, s.delivery_days_max, s.terms_url`;

const toShop = (r: TShopRow): IOnlineShop => ({
  url: r.shop_url,
  freeDeliveryFrom: r.free_delivery_from ?? undefined,
  deliveryFee: r.delivery_fee ?? undefined,
  minOrder: r.min_order ?? undefined,
  deliveryDays:
    r.delivery_days_min !== null && r.delivery_days_max !== null ? { min: r.delivery_days_min, max: r.delivery_days_max } : undefined,
  termsUrl: r.terms_url ?? undefined,
});

/** a chain's web shop (migration 0128) */
export const loadOnlineShop = async (db: TDrizzleDB, chainId: string): Promise<IOnlineShop | undefined> => {
  const [row] = await db.execute<TShopRow>(sql`select ${SHOP_COLUMNS} from online_shops s where s.chain_id = ${chainId}::uuid`);
  return row ? toShop(row) : undefined;
};

/** the web shops that have a product in stock, cheapest first, one line a
 *  chain. A price finds its product through the listing it was matched to, so a merge
 *  or split of the product moves it too */
export const loadOnlineOffers = async (
  db: TDrizzleDB,
  goldProductId: string,
): Promise<IOnlineOffer[]> => {
  const rows = await db.execute<
    TShopRow & {
      chain_id: string;
      slug: string;
      name: string;
      logo_url: string | null;
      logo_on_dark: boolean;
      url: string;
      price: number;
      regular: number | null;
    }
  >(sql`
    select c.id as chain_id, c.slug, c.name, c.logo_url, c.logo_on_dark, ${SHOP_COLUMNS}, p.url, p.price, p.regular
    from online_shops s
    join chains c on c.id = s.chain_id and c.enabled
    join lateral (
      select op.url, op.price, op.regular
      from silver_products_gold_product l
      join silver_products sp on sp.id = l.silver_product_id and sp.chain_id = s.chain_id and sp.check_status in ('legacy', 'checked')
      join online_prices op on op.chain_id = sp.chain_id and op.raw_string = sp.raw_string
      where l.gold_product_id = ${goldProductId}::uuid
        and op.seen_on >= (now() at time zone 'Europe/Skopje')::date - ${ONLINE_PRICE_DAYS}::int
      order by op.price, op.shop_product_id limit 1) p on true
    order by p.price, c.name`);
  return rows.map((r) => ({
    chain: { id: r.chain_id, slug: r.slug, name: r.name, logoUrl: r.logo_url ?? undefined, logoOnDark: r.logo_on_dark || undefined },
    price: r.price,
    regularPrice: r.regular !== null && r.regular > r.price ? r.regular : undefined,
    url: r.url,
    shop: toShop(r),
  }));
};

/** the same for a whole shopping list: every web shop's price for each
 *  product it has in stock, one line a chain and product */
export const loadListOnlineOffers = async (
  db: TDrizzleDB,
  goldProductIds: string[],
): Promise<(IOnlineOffer & { goldProductId: string })[]> => {
  if (!goldProductIds.length) return [];
  const rows = await db.execute<
    TShopRow & { gold_id: string; chain_id: string; slug: string; name: string; logo_url: string | null; logo_on_dark: boolean; url: string; price: number }
  >(sql`
    select distinct on (l.gold_product_id, c.id) l.gold_product_id as gold_id, c.id as chain_id, c.slug, c.name, c.logo_url,
           c.logo_on_dark, ${SHOP_COLUMNS}, op.url, op.price
    from silver_products_gold_product l
    join silver_products sp on sp.id = l.silver_product_id and sp.check_status in ('legacy', 'checked')
    join online_shops s on s.chain_id = sp.chain_id
    join chains c on c.id = s.chain_id and c.enabled
    join online_prices op on op.chain_id = sp.chain_id and op.raw_string = sp.raw_string
    where l.gold_product_id in (${sql.join(goldProductIds.map((id) => sql`${id}::uuid`), sql`, `)})
      and op.seen_on >= (now() at time zone 'Europe/Skopje')::date - ${ONLINE_PRICE_DAYS}::int
    order by l.gold_product_id, c.id, op.price, op.shop_product_id`);
  return rows.map((r) => ({
    goldProductId: r.gold_id,
    chain: { id: r.chain_id, slug: r.slug, name: r.name, logoUrl: r.logo_url ?? undefined, logoOnDark: r.logo_on_dark || undefined },
    price: Number(r.price),
    url: r.url,
    shop: toShop(r),
  }));
};
