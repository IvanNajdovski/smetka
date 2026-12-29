import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { IReceiptWorthToday } from '@smetka/shared-types';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { ReceiptsService } from './receipts.service.js';

const id = (n: number) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const [USER, RECEIPT, LINE, MILK, YOGURT, BREAD, SILVER, KAM, VERO] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);
const DRAFT = 'aaaaaaaa-0000-4000-8000-000000000000';
const SCHEMA = `receipts_test_${process.pid}`;

// The stats of a changed or removed purchase, and what "today" counts, on a
// real Postgres in a throwaway schema (SAVINGS_TEST_SOCKET, see the root
// CLAUDE.md).
describe.skipIf(!process.env.SAVINGS_TEST_SOCKET)('receipt stats in Postgres', () => {
  let pg: ReturnType<typeof postgres>;
  let service: ReceiptsService;

  beforeAll(async () => {
    pg = postgres({ host: process.env.SAVINGS_TEST_SOCKET, database: 'postgres', max: 1, onnotice: () => undefined });
    service = new ReceiptsService(drizzle(pg) as TDrizzleDB);
    // the archive's price isn't what's tested
    (service as unknown as { withDatabasePrice: unknown }).withDatabasePrice = async (line: unknown) => line;
    await pg.unsafe(`
      create schema ${SCHEMA};
      set search_path = ${SCHEMA};
      create table stores(id uuid primary key, name text);
      create table receipts(id uuid primary key, user_id uuid, store_id uuid, chain_id uuid, device_serial text, receipt_number text, purchased_at timestamptz,
        total numeric(10,2), vat_total numeric(10,2), parse_status text, saved boolean, created_at timestamptz,
        unique (device_serial, receipt_number, saved));
      create table receipt_lines(id uuid primary key default gen_random_uuid(), receipt_id uuid, chain_sku text, raw_string text,
        qty numeric(10,3), unit_price numeric(10,2), line_total numeric(10,2), listed_price numeric(10,2), pack_units int,
        vat_class text default 'A', gold_product_id uuid, matched_by text, hand_picked boolean not null default false);
      create table silver_products(id uuid primary key, chain_id uuid, chain_sku text);
      create table silver_products_gold_product(silver_product_id uuid, gold_product_id uuid);
      create table gold_products(id uuid primary key, canonical_name text, canonical_name_en text, image_url text);
      create table chains(id uuid primary key, name text, slug text, logo_url text, logo_on_dark boolean default false);
      create table gold_chain_prices(day date, gold_product_id uuid, chain_id uuid, price numeric, second_class boolean default false, short_dated boolean default false, reduced boolean default false);
      create table gold_price_history(gold_product_id uuid, chain_id uuid, price float8, first_day date, last_day date);
      create table user_product_stats(user_id uuid, gold_product_id uuid check (gold_product_id <> '${BREAD}'),
        purchase_count int not null default 0, avg_interval_days numeric(8,2), last_purchased_at timestamptz,
        avg_price_paid numeric(10,2), muted boolean not null default false, notify boolean not null default true,
        availability_alert jsonb, alert_target int, alert_chain uuid, alert_store uuid, alert_weekly boolean not null default false,
        created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
        primary key (user_id, gold_product_id));
      insert into gold_products(id, canonical_name) values ('${MILK}','Млеко'),('${YOGURT}','Јогурт'),('${BREAD}','Леб');
      insert into silver_products values ('${SILVER}','${KAM}',null);
      insert into chains(id,name,slug) values ('${KAM}','КАМ','kam'),('${VERO}','Веро','vero');`);
  });

  afterAll(async () => {
    await pg.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await pg.end();
  });

  // one saved receipt from yesterday, its line matched to milk
  beforeEach(async () => {
    await pg.unsafe(`
      delete from user_product_stats; delete from receipt_lines; delete from receipts; delete from gold_chain_prices;
      insert into receipts(id,user_id,store_id,chain_id,device_serial,receipt_number,purchased_at,total,parse_status,saved,created_at) values ('${RECEIPT}','${USER}',null,'${KAM}','AC1','1',now() - interval '2 days',70,'ok',true,now() - interval '1 day');
      insert into receipt_lines(id,receipt_id,raw_string,qty,unit_price,line_total,gold_product_id)
        values ('${LINE}','${RECEIPT}','МЛЕКО',1,70,70,'${MILK}');`);
  });

  const milkRow = (made: string, columns = '', values = '') =>
    pg.unsafe(`insert into user_product_stats(user_id,gold_product_id,purchase_count,avg_price_paid,created_at${columns})
      values ('${USER}','${MILK}',1,70,now() - interval '${made}'${values})`);
  const pick = async (product: string) => {
    await pg.unsafe(`delete from silver_products_gold_product;
      insert into silver_products_gold_product values ('${SILVER}','${product}')`);
    return service.matchLine(USER, RECEIPT, LINE, { silverProductId: SILVER });
  };
  const stats = async () =>
    Object.fromEntries(
      (await pg.unsafe('select * from user_product_stats')).map((r) => [r.gold_product_id as string, r]),
    );

  it('follows a scanned product with its bell off, not an unticked one, and leaves one already followed alone', async () => {
    const saveDraft = async (notFollowed: string[]) => {
      await pg.unsafe('update receipts set saved = false');
      await service.save(USER, RECEIPT, notFollowed);
      return (await stats())[MILK];
    };
    expect(await saveDraft([MILK])).toMatchObject({ purchase_count: 1, muted: true, notify: true });
    await pg.unsafe('delete from user_product_stats');
    expect(await saveDraft([])).toMatchObject({ purchase_count: 1, muted: false, notify: false });
    await pg.unsafe('delete from user_product_stats');
    await milkRow('30 days');
    expect(await saveDraft([MILK])).toMatchObject({ purchase_count: 2, muted: false, notify: true });
    await pg.unsafe('update user_product_stats set muted = true');
    expect(await saveDraft([])).toMatchObject({ muted: false, notify: false });
  });

  it('counts two sachets of a box of 30 at the price of the box, today and in the stats', async () => {
    await pg.unsafe(`update receipts set saved = false, total = 60.74;
      update receipt_lines set qty = 2, unit_price = 30.37, line_total = 60.74, pack_units = 30;
      insert into gold_chain_prices(day,gold_product_id,chain_id,price) values (current_date,'${MILK}','${KAM}',911)`);
    await service.save(USER, RECEIPT);
    expect((await stats())[MILK]).toMatchObject({ purchase_count: 1, avg_price_paid: '911.10' });
    const { worthToday } = service as unknown as {
      worthToday: (userId: string, ids: string[]) => Promise<{ byReceipt: Map<string, { atChain?: number }> }>;
    };
    const worth = (await worthToday.call(service, USER, [RECEIPT])).byReceipt.get(RECEIPT);
    // 2/30 of 911 den, not 2 x 911
    expect(JSON.stringify(worth)).toContain('60.7');
    expect(JSON.stringify(worth)).not.toContain('1822');
  });

  it('prices the basket at each chain now and 3 months ago, by the price held longest that week', async () => {
    // 20 products bought twice at KAM, all sold at Vero too; Vero went from 100 to 110,
    // with a one-day offer inside the week 3 months ago
    await pg.unsafe(`
      delete from receipt_lines;
      create temp table bought as select gen_random_uuid() as g from generate_series(1, 20);
      insert into receipt_lines(receipt_id,raw_string,qty,unit_price,line_total,gold_product_id)
        select '${RECEIPT}','X',2,100,200,g from bought;
      insert into gold_price_history
        select g, '${KAM}'::uuid, 100, current_date - 10, current_date - 1 from bought union all
        select g, '${VERO}'::uuid, 110, current_date - 10, current_date - 1 from bought union all
        select g, '${VERO}'::uuid, 100, current_date - 130, (current_date - 1 - interval '3 months')::date - 1 from bought union all
        select g, '${VERO}'::uuid, 50, (current_date - 1 - interval '3 months')::date, (current_date - 1 - interval '3 months')::date from bought`);
    const result = await service.inflationByChain(USER);
    expect(result.products).toBe(20);
    expect(result.chains.find((c) => c.slug === 'vero')).toMatchObject({
      periods: [{ months: 3, changePct: 10, products: 20, totalHere: 4400, totalUsual: 4000 }],
      noHistoryMonths: [6, 12],
    });
    // KAM sells them, but its prices only go back 10 days
    expect(result.chains.find((c) => c.slug === 'kam')).toMatchObject({ isUsual: true, periods: [], noHistoryMonths: [3, 6, 12] });
    // another user's receipts, or a draft, never count
    expect(await service.inflationByChain(VERO)).toEqual({ products: 0, chains: [] });
    await pg.unsafe('drop table bought; delete from gold_price_history; update receipts set saved = false');
    expect(await service.inflationByChain(USER)).toEqual({ products: 0, chains: [] });
  });

  it('says how many products a Save put on My products', async () => {
    await pg.unsafe(`update receipts set saved = false;
      insert into receipt_lines(receipt_id,raw_string,qty,unit_price,line_total,gold_product_id) values
        ('${RECEIPT}','МЛЕКО',1,70,70,'${MILK}'),('${RECEIPT}','ЈОГУРТ',1,30,30,'${YOGURT}')`);
    await milkRow('30 days');
    expect(await service.save(USER, RECEIPT)).toMatchObject({ addedCount: 1 });
    expect(await service.save(USER, RECEIPT)).toMatchObject({ addedCount: 0 });
  });

  it('records the step that matched a line, a miss too, and a product picked by hand', async () => {
    const record = async () => (await pg.unsafe('select matched_by, hand_picked from receipt_lines'))[0];
    await pg.unsafe('update receipts set saved = false; update receipt_lines set gold_product_id = null');
    const resolving = service as unknown as { resolveLines: (lines: object[]) => Promise<object[]> };
    const { resolveLines } = resolving;
    const answer = (found: object) => {
      resolving.resolveLines = async ([line]) => [{ ...line, ...found }];
      return service.resolveLine(USER, RECEIPT, LINE);
    };
    try {
      await answer({ matchedBy: 'none' });
      expect(await record()).toEqual({ matched_by: 'none', hand_picked: false });
      expect(await answer({ matchedBy: 'sku', goldProductId: MILK })).toMatchObject({ goldProductId: MILK });
    } finally {
      resolving.resolveLines = resolveLines;
    }
    await pick(MILK); // the one it had: still an automatic match
    expect(await record()).toEqual({ matched_by: 'sku', hand_picked: false });
    await pick(YOGURT);
    expect(await record()).toEqual({ matched_by: 'sku', hand_picked: true });
  });

  it('finds receipts by product, printed text or chain, and by chain id', async () => {
    const quiet = service as unknown as Record<string, unknown>;
    quiet.usuallyCheaper = async () => ({ counts: new Map(), byProduct: new Map() });
    const found = async (query: object) => (await service.list(USER, { limit: 20, offset: 0, ...query })).items.length;
    expect(await found({ q: 'Млеко' })).toBe(1);
    expect(await found({ q: 'МЛЕК' })).toBe(1);
    expect(await found({ q: 'КАМ' })).toBe(1);
    expect(await found({ q: 'Јогурт' })).toBe(0);
    expect(await found({ q: '%' })).toBe(0);
    expect(await found({ chainId: KAM })).toBe(1);
    expect(await found({ chainId: VERO })).toBe(0);
    const page = await service.list(USER, { limit: 20, offset: 0, chainId: VERO });
    expect(page.chains).toEqual([{ id: KAM, name: 'КАМ' }]);
    delete quiet.usuallyCheaper;
  });

  it('follows the products of a receipt that does not add up, without counting them', async () => {
    await pg.unsafe("update receipts set saved = false, total = 99");
    expect(await service.save(USER, RECEIPT)).toMatchObject({ saved: true, parseStatus: 'total_mismatch' });
    expect((await stats())[MILK]).toMatchObject({ purchase_count: 0, muted: false, notify: false });
  });

  // the same paper scanned again: a draft beside the saved receipt
  const scanAgain = (status: string) =>
    pg.unsafe(`
      update receipts set parse_status = '${status}';
      insert into receipts(id,user_id,chain_id,device_serial,receipt_number,purchased_at,total,parse_status,saved,created_at)
        values ('${DRAFT}','${USER}','${KAM}','AC1','1',now() - interval '2 days',70,'ok',false,now());
      insert into receipt_lines(receipt_id,raw_string,qty,unit_price,line_total,gold_product_id) values ('${DRAFT}','МЛЕКО',1,70,70,'${MILK}');`);
  const receiptIds = async () => (await pg.unsafe('select id from receipts')).map((r) => r.id as string);

  it('keeps the saved receipt when a rescan is cancelled', async () => {
    await scanAgain('total_mismatch');
    await service.discardDraft(USER, DRAFT);
    expect(await receiptIds()).toEqual([RECEIPT]);
    expect(await pg.unsafe('select receipt_id from receipt_lines')).toMatchObject([{ receipt_id: RECEIPT }]);
  });

  it('replaces the saved receipt when the rescan is saved', async () => {
    await scanAgain('total_mismatch');
    await service.save(USER, DRAFT);
    expect(await receiptIds()).toEqual([DRAFT]);
    expect((await stats())[MILK]).toMatchObject({ purchase_count: 1 });
  });

  it('counts the purchase once when the saved receipt became ok meanwhile', async () => {
    await milkRow('1 hour');
    await scanAgain('ok');
    await service.save(USER, DRAFT);
    expect(await receiptIds()).toEqual([DRAFT]);
    expect((await stats())[MILK]).toMatchObject({ purchase_count: 1 });
  });

  it("never discards a saved receipt or another user's draft", async () => {
    await service.discardDraft(USER, RECEIPT);
    await scanAgain('total_mismatch');
    await service.discardDraft(BREAD, DRAFT);
    expect(await receiptIds()).toHaveLength(2);
  });

  it('keeps the receipt when the scan is left while it saves', async () => {
    await pg.unsafe('update receipts set saved = false');
    // a second connection saves: it holds the row, then discard has to wait for it
    const other = postgres({
      host: process.env.SAVINGS_TEST_SOCKET,
      database: 'postgres',
      max: 1,
      onnotice: () => undefined,
      connection: { search_path: SCHEMA },
    });
    try {
      let discarding: Promise<void> | undefined;
      await other.begin(async (tx) => {
        await tx.unsafe(`select id from receipts where id = '${RECEIPT}' for update`);
        discarding = service.discardDraft(USER, RECEIPT);
        await new Promise((resolve) => setTimeout(resolve, 200));
        await tx.unsafe(`update receipts set saved = true where id = '${RECEIPT}'`);
      });
      await discarding;
    } finally {
      await other.end();
    }
    expect(await receiptIds()).toEqual([RECEIPT]);
  });

  it('saves nothing when following fails, so Save can be pressed again', async () => {
    // the stats table refuses bread
    await pg.unsafe(`update receipts set saved = false, total = 99; update receipt_lines set gold_product_id = '${BREAD}'`);
    await expect(service.save(USER, RECEIPT)).rejects.toThrow();
    expect(await pg.unsafe('select saved from receipts')).toMatchObject([{ saved: false }]);
  });

  it('moves the purchase, and drops a row only the receipt made', async () => {
    await milkRow('1 hour');
    await pick(YOGURT);
    const rows = await stats();
    expect(Object.keys(rows)).toEqual([YOGURT]);
    expect(rows[YOGURT]).toMatchObject({ purchase_count: 1, avg_price_paid: '70.00' });
  });

  it('keeps a product followed before the receipt, with its bell', async () => {
    await milkRow('3 days', ',notify', ',false');
    await pick(YOGURT);
    expect((await stats())[MILK]).toMatchObject({ purchase_count: 0, avg_price_paid: null, notify: false });
  });

  it('keeps a product with an alert set on it', async () => {
    await milkRow('1 hour', ',alert_target', ',50');
    await pick(YOGURT);
    expect((await stats())[MILK]).toMatchObject({ purchase_count: 0, alert_target: 50 });
  });

  it('keeps a followed product when its receipt is removed', async () => {
    await milkRow('3 days');
    await service.remove(USER, RECEIPT);
    expect((await stats())[MILK]).toMatchObject({ purchase_count: 0 });
    expect(await pg.unsafe('select 1 from receipts')).toHaveLength(0);
  });

  it('changes neither the line nor the stats when the rebuild fails', async () => {
    await milkRow('1 hour');
    // the stats table refuses bread, halfway through the rebuild
    await expect(pick(BREAD)).rejects.toThrow();
    expect((await stats())[MILK]).toMatchObject({ purchase_count: 1, avg_price_paid: '70.00' });
    const [line] = await pg.unsafe('select gold_product_id from receipt_lines');
    expect(line.gold_product_id).toBe(MILK);
  });

  it("counts a product printed three times once, and all of it in the saving", async () => {
    await pg.unsafe(`
      insert into receipt_lines(receipt_id,raw_string,qty,unit_price,line_total,gold_product_id) values
        ('${RECEIPT}','МЛЕКО',1,70,70,'${MILK}'),('${RECEIPT}','МЛЕКО',1,70,70,'${MILK}'),('${RECEIPT}','ЛЕБ',1,40,40,'${BREAD}');
      insert into gold_chain_prices(day,gold_product_id,chain_id,price) values
        (current_date,'${MILK}','${KAM}',72),(current_date,'${MILK}','${VERO}',62),(current_date,'${BREAD}','${KAM}',40);`);
    const { byReceipt } = await (
      service as unknown as {
        worthToday: (user: string, receipts: string[]) => Promise<{ byReceipt: Map<string, IReceiptWorthToday> }>;
      }
    ).worthToday(USER, [RECEIPT]);
    expect(byReceipt.get(RECEIPT)).toMatchObject({
      matchedLines: 2,
      atChainLines: 2,
      chains: [{ name: 'Веро', found: 1, compared: 1, saving: 30 }],
    });
  });
});
