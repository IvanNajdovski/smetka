import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, expect, describe, it } from 'vitest';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { ReceiptsService } from './receipts.service.js';

const id = (n: number) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const [USER, STRANGER, KAM, DAIRY, MILKS, MILK] = [1, 2, 3, 4, 5, 6].map(id);
const SCHEMA = `spending_test_${process.pid}`;

// One month by chain and category on a real Postgres in a throwaway schema
// (SAVINGS_TEST_SOCKET, see the root CLAUDE.md).
describe.skipIf(!process.env.SAVINGS_TEST_SOCKET)('spending breakdown in Postgres', () => {
  let pg: ReturnType<typeof postgres>;
  let service: ReceiptsService;

  beforeAll(async () => {
    pg = postgres({ host: process.env.SAVINGS_TEST_SOCKET, database: 'postgres', max: 1, onnotice: () => undefined });
    service = new ReceiptsService(drizzle(pg) as TDrizzleDB);
    await pg.unsafe(`
      create schema ${SCHEMA};
      set search_path = ${SCHEMA};
      create table chains(id uuid primary key, name text, slug text, logo_url text, logo_on_dark boolean default false);
      create table categories(id uuid primary key, name text, name_en text, parent_id uuid);
      create table category_translations(category_id uuid, locale text, name text);
      create table gold_products(id uuid primary key, category_id uuid, canonical_name text, canonical_name_en text, image_url text);
      create table receipts(id uuid primary key, user_id uuid, chain_id uuid, purchased_at timestamptz, total numeric(10,2), parse_status text, saved boolean);
      create table receipt_lines(receipt_id uuid, line_total numeric(10,2), gold_product_id uuid, raw_string text default 'СУРОВ', qty numeric(10,3) default 1);
      insert into chains(id,name,slug) values ('${KAM}','КАМ','kam');
      insert into categories values ('${DAIRY}','Млечни','Dairy',null),('${MILKS}','Млеко','Milk','${DAIRY}');
      insert into category_translations values ('${MILKS}','sq','Qumësht');
      insert into gold_products values ('${MILK}','${MILKS}','Млеко 1л','Milk 1l',null);
      insert into receipts values
        ('${id(7)}','${USER}','${KAM}','2026-11-30 23:30+00',100,'ok',true),
        ('${id(8)}','${USER}',null,'2026-12-15 10:00+00',50,'ok',true),
        ('${id(9)}','${USER}','${KAM}','2026-11-10 10:00+00',999,'ok',true),
        ('aaaaaaaa-0000-4000-8000-000000000000','${USER}','${KAM}','2026-12-10 10:00+00',999,'total_mismatch',true),
        ('bbbbbbbb-0000-4000-8000-000000000000','${USER}','${KAM}','2026-12-10 10:00+00',999,'ok',false),
        ('cccccccc-0000-4000-8000-000000000000','${STRANGER}','${KAM}','2026-12-10 10:00+00',999,'ok',true);
      insert into receipt_lines(receipt_id,line_total,gold_product_id) values ('${id(7)}',70,'${MILK}'),('${id(7)}',30,null),('${id(8)}',50,null),
        ('cccccccc-0000-4000-8000-000000000000',999,'${MILK}');`);
  });

  afterAll(async () => {
    await pg.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await pg.end();
  });

  it("counts the user's saved ok receipts of the Skopje month, split both ways", async () => {
    // 23:30 UTC on 30 November is already December in Skopje
    expect(await service.spendingBreakdown(USER, { month: '2026-12' })).toEqual({
      month: '2026-12',
      total: 150,
      receiptCount: 2,
      chains: [
        { chain: { id: KAM, name: 'КАМ', slug: 'kam', logoUrl: undefined, logoOnDark: undefined }, total: 100, receiptCount: 1 },
        { chain: undefined, total: 50, receiptCount: 1 },
      ],
      departments: [
        {
          id: DAIRY, name: 'Млечни', nameEn: 'Dairy', nameSq: undefined, total: 70,
          subcategories: [{ id: MILKS, name: 'Млеко', nameEn: 'Milk', nameSq: 'Qumësht', total: 70 }],
        },
      ],
      uncategorized: 80,
    });
  });

  it('stops after the first days, for comparing with a month still running', async () => {
    expect(await service.spendingBreakdown(USER, { month: '2026-12', days: 14 })).toMatchObject({ total: 100, receiptCount: 1 });
    expect(await service.spendingBreakdown(USER, { month: '2026-12', days: 15 })).toMatchObject({ total: 150, receiptCount: 2 });
  });

  it("lists a category's products, and without one the lines to sort with their receipts", async () => {
    const products = await service.spendingItems(USER, { month: '2026-12', categoryId: MILKS });
    expect(products.items).toMatchObject([{ goldProductId: MILK, name: 'Млеко 1л', nameEn: 'Milk 1l', total: 70, qty: 1, lineCount: 1 }]);
    expect(products.items[0].receiptId).toBeUndefined();

    const lines = await service.spendingItems(USER, { month: '2026-12' });
    expect(lines.items.map((i) => [i.receiptId, i.name, i.total, i.chainName])).toEqual([
      [id(8), 'СУРОВ', 50, undefined],
      [id(7), 'СУРОВ', 30, 'КАМ'],
    ]);
    expect(lines.items[1].purchasedAt).toBe('2026-11-30T23:30:00.000Z');
  });
});
