import { sql } from 'drizzle-orm';

import type { TDrizzleDB } from '../database/drizzle.provider.js';

type TTx = Parameters<Parameters<TDrizzleDB['transaction']>[0]>[0];

/** Everything an account holds, removed in one transaction: receipts and
 *  their lines, followed products, the notification history, then the
 *  user row (shopping lists, push notifications and email tokens go with
 *  it, ON DELETE CASCADE). Used by "Delete account" and by Admin > Users. */
export const deleteAccountData = async (db: TDrizzleDB, userId: string): Promise<void> => {
  await db.transaction(async (tx: TTx) => {
    await tx.execute(sql`delete from receipt_lines where receipt_id in (select id from receipts where user_id = ${userId})`);
    await tx.execute(sql`delete from receipts where user_id = ${userId}`);
    await tx.execute(sql`delete from user_product_stats where user_id = ${userId}`);
    await tx.execute(sql`delete from notification_log where user_id = ${userId}`);
    await tx.execute(sql`delete from app_users where id = ${userId}`);
  });
};

/** "Download my data": the account's own rows, as stored (no password hash,
 *  no tokens), each product named so the file reads on its own */
export const exportAccountData = async (db: TDrizzleDB, userId: string) => {
  const rows = async (query: ReturnType<typeof sql>) => [...(await db.execute<Record<string, unknown>>(query))];
  const [receipts, shoppingLists, followedProducts, notifications, settings] = await Promise.all([
    rows(sql`
      select r.id, r.purchased_at, r.total, r.vat_total, r.receipt_number, r.device_serial, r.saved, r.created_at,
        ch.name as chain, st.name as store,
        coalesce((select json_agg(json_build_object('raw', l.raw_string, 'qty', l.qty, 'unit_price', l.unit_price,
            'line_total', l.line_total, 'product', g.canonical_name) order by l.id)
          from receipt_lines l left join gold_products g on g.id = l.gold_product_id where l.receipt_id = r.id), '[]') as lines
      from receipts r left join chains ch on ch.id = r.chain_id left join stores st on st.id = r.store_id
      where r.user_id = ${userId} order by r.purchased_at`),
    rows(sql`select id, name, items, created_at, share_token is not null as shared from shopping_lists where user_id = ${userId} order by created_at`),
    rows(sql`
      select g.canonical_name as product, s.purchase_count, s.last_purchased_at, s.avg_price_paid, s.muted, s.notify
      from user_product_stats s join gold_products g on g.id = s.gold_product_id where s.user_id = ${userId}`),
    rows(sql`
      select n.*, g.canonical_name as product from notification_log n
      left join gold_products g on g.id = n.gold_product_id where n.user_id = ${userId}`),
    rows(sql`select town, favorite_chain_ids from user_settings where user_id = ${userId}`),
  ]);
  return { receipts, shoppingLists, followedProducts, notifications, settings: settings[0] ?? null };
};
