import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { expect, it } from 'vitest';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { WatchlistService } from './watchlist.service.js';

it.skipIf(!process.env.SAVINGS_TEST_SOCKET)('stores alert choices independently for each account and preserves them on undo', async () => {
  const pg = postgres({ host: process.env.SAVINGS_TEST_SOCKET, database: 'postgres', max: 1 });
  const service = new WatchlistService(drizzle(pg) as TDrizzleDB);
  const product = crypto.randomUUID();
  const first = crypto.randomUUID();
  const second = crypto.randomUUID();
  try {
    await pg.unsafe(`
      create temp table gold_products(id uuid primary key);
      create temp table user_product_stats(
        user_id uuid, gold_product_id uuid, muted boolean, notify boolean default true,
        purchase_count int, avg_interval_days numeric, last_purchased_at timestamptz, avg_price_paid numeric,
        availability_alert jsonb, alert_target int, alert_chain uuid, alert_store uuid, alert_weekly boolean,
        created_at timestamptz, updated_at timestamptz, primary key(user_id,gold_product_id)
      );
    `);
    await pg`insert into gold_products values (${product})`;
    await service.follow(first, product, false);
    await service.follow(second, product);
    expect(await service.ids(first)).toEqual([product]);
    expect(await service.quietIds(first)).toEqual([product]);
    expect(await service.quietIds(second)).toEqual([]);
    await service.remove(first, product);
    expect(await service.ids(first)).toEqual([]);
    await service.follow(first, product);
    expect(await service.quietIds(first)).toEqual([product]);
    await service.remove(first, product);
    await service.follow(first, product, true);
    expect(await service.ids(first)).toEqual([product]);
    expect(await service.quietIds(first)).toEqual([]);
    await service.setNotify(first, product, false);
    expect(await service.quietIds(first)).toEqual([product]);
    expect(await service.quietIds(second)).toEqual([]);
  } finally {
    await pg.end();
  }
});
