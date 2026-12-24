import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PriceVerdictEnum } from '@smetka/shared-types';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { priceCheckOf } from './landing.helpers.js';
import { LandingService } from './landing.service.js';

const DAY = '2026-12-22';
const back = (n: number) => new Date(Date.parse(DAY) - n * 86_400_000).toISOString().slice(0, 10);
/** a chain's price on each of the 29 days before today, by days back */
const month = (chainId: string, price: (n: number) => number | undefined) =>
  Array.from({ length: 29 }, (_, i) => ({ chainId, day: back(i + 1), price: price(i + 1) })).filter(
    (h): h is { chainId: string; day: string; price: number } => h.price !== undefined,
  );
const verdict = (price: number, history: ReturnType<typeof month>) =>
  priceCheckOf(DAY, [{ chainId: 'a', price }], history)?.verdict;

describe('priceCheckOf', () => {
  it('compares today with the usual day', () => {
    const steady = month('a', (n) => (n === 10 ? 60 : n === 20 ? 90 : 80));
    expect(priceCheckOf(DAY, [{ chainId: 'a', price: 70 }], steady)).toEqual({
      day: DAY, days: 30, price: 70, low: 60, high: 90, usual: 80, verdict: PriceVerdictEnum.Good,
    });
    expect(verdict(60, steady)).toBe(PriceVerdictEnum.Lowest);
    expect(verdict(79, steady)).toBe(PriceVerdictEnum.Usual);
    expect(verdict(85, steady)).toBe(PriceVerdictEnum.High);
  });

  it('never calls an unchanged price the lowest', () => {
    expect(verdict(80, month('a', () => 80))).toBe(PriceVerdictEnum.Usual);
    // a "sale" on for most of the month is the usual price
    expect(verdict(60, month('a', (n) => (n > 20 ? 80 : 60)))).toBe(PriceVerdictEnum.Usual);
  });

  it('says nothing without enough days, or when the cheapest chain is new', () => {
    expect(priceCheckOf(DAY, [], month('a', () => 80))).toBeUndefined();
    expect(verdict(60, month('a', (n) => (n <= 22 ? 80 : undefined)))).toBeUndefined();
    expect(verdict(60, month('a', (n) => (n <= 23 ? 80 : undefined)))).toBe(PriceVerdictEnum.Lowest);
    const today = [{ chainId: 'a', price: 80 }, { chainId: 'new', price: 60 }];
    expect(priceCheckOf(DAY, today, [...month('a', () => 80), ...month('new', (n) => (n < 5 ? 60 : undefined))])).toBeUndefined();
  });

  it("leaves a new chain's days out of the range", () => {
    const today = [{ chainId: 'a', price: 70 }, { chainId: 'new', price: 75 }];
    const check = priceCheckOf(DAY, today, [...month('a', () => 80), ...month('new', (n) => (n < 5 ? 50 : undefined))]);
    expect(check).toMatchObject({ low: 70, verdict: PriceVerdictEnum.Lowest });
  });
});

const id = (n: number) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const [MILK, SILVER, RAW, KAM, VERO, SILVER2, RAW2, BREAD, RAW3] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);
const SCHEMA = `price_check_test_${process.pid}`;

// The query on a real Postgres in a throwaway schema (SAVINGS_TEST_SOCKET,
// see the root CLAUDE.md).
describe.skipIf(!process.env.SAVINGS_TEST_SOCKET)('productPriceCheck in Postgres', () => {
  let pg: ReturnType<typeof postgres>;
  let service: LandingService;

  beforeAll(async () => {
    pg = postgres({ host: process.env.SAVINGS_TEST_SOCKET, database: 'postgres', max: 1, onnotice: () => undefined });
    await pg.unsafe(`
      create schema ${SCHEMA};
      set search_path = ${SCHEMA};
      create table categories(id uuid primary key, parent_id uuid, name_en text);
      create table gold_products(id uuid primary key, status text, category_id uuid);
      create table chains(id uuid primary key, enabled boolean);
      create table silver_products(id uuid primary key, check_status text);
      create table silver_products_gold_product(silver_product_id uuid, gold_product_id uuid);
      create table raw_products(id uuid primary key, chain_id uuid, silver_product_id uuid, second_class boolean default false, short_dated boolean default false, reduced boolean default false);
      create table prices(id int primary key, raw_product_id uuid, price numeric(10,2));
      create table stores(store_no int primary key, excluded_from_comparison boolean default false);
      create table price_stores(price_id int, store_no int, first_seen date, last_seen date);
      create table gold_chain_prices(day date, chain_id uuid, gold_product_id uuid, second_class boolean, price float8, short_dated boolean default false, reduced boolean default false);
      create table unconfirmed_prices(day date, chain_id uuid, gold_product_id uuid);
      insert into gold_products values ('${MILK}','released',null);
      insert into chains values ('${KAM}',true),('${VERO}',true);
      insert into silver_products values ('${SILVER}','checked'),('${SILVER2}','checked');
      insert into silver_products_gold_product values ('${SILVER}','${MILK}'),('${SILVER2}','${MILK}');
      insert into raw_products values ('${RAW}','${KAM}','${SILVER}'),('${RAW2}','${VERO}','${SILVER2}');
      insert into stores values (1,false),(2,false),(3,false),(9,true);`);
  });

  afterAll(async () => {
    await pg.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await pg.end();
  });

  // KAM: 80 for a long time at three stores, one at 100 now and then; 70 today
  // answers are kept in memory, so changed prices need a new service
  const start = () => (service = new LandingService(drizzle(pg) as TDrizzleDB));

  beforeEach(async () => {
    start();
    await pg.unsafe(`
      delete from prices; delete from price_stores; delete from gold_chain_prices; delete from unconfirmed_prices;
      insert into prices values (1,'${RAW}',80),(2,'${RAW}',100),(3,'${RAW}',70),(4,'${RAW}',10),(5,'${RAW2}',40);
      insert into price_stores values (1,1,'2026-01-01','${back(1)}'),(1,2,'2026-01-01','${back(1)}'),
        (2,3,'${back(12)}','${back(8)}'),(3,1,'${DAY}','${DAY}'),
        (4,9,'2026-01-01','${DAY}'),(4,1,'2025-01-01','${back(30)}');
      insert into gold_chain_prices values ('${DAY}','${KAM}','${MILK}',false,70),('${DAY}','${KAM}','${MILK}',true,20);`);
  });

  it("reads each day's median from the spans: no excluded store, nothing over 30 days old", async () => {
    expect(await service.productPriceCheck(MILK)).toEqual({
      check: { day: DAY, days: 30, price: 70, low: 70, high: 80, usual: 80, verdict: PriceVerdictEnum.Lowest },
    });
  });

  it('answers for several at once, leaves out one it knows nothing about, and keeps the answers', async () => {
    // bread is its own listing at Vero (its silver row's id is its own)
    await pg.unsafe(`
      insert into gold_products values ('${BREAD}','released',null);
      insert into silver_products values ('${BREAD}','checked');
      insert into silver_products_gold_product values ('${BREAD}','${BREAD}');
      insert into raw_products values ('${RAW3}','${VERO}','${BREAD}');
      insert into prices values (6,'${RAW3}',40);
      insert into price_stores values (6,2,'2026-01-01','${back(1)}');
      insert into gold_chain_prices values ('${DAY}','${VERO}','${BREAD}',false,48);`);
    const unknown = '00000000-0000-4000-8000-000000000000';
    const { checks } = await service.productPriceChecks([MILK, BREAD, unknown, MILK]);
    expect(Object.keys(checks).sort()).toEqual([MILK, BREAD].sort());
    expect(checks[MILK]).toMatchObject({ price: 70, usual: 80, verdict: PriceVerdictEnum.Lowest });
    expect(checks[BREAD]).toMatchObject({ price: 48, usual: 40, verdict: PriceVerdictEnum.High });
    await pg.unsafe('delete from prices');
    expect(await service.productPriceChecks([MILK, BREAD])).toEqual({ checks });
  });

  it('leaves out prices the comparisons do not trust', async () => {
    await pg.unsafe(`
      insert into gold_chain_prices values ('${DAY}','${VERO}','${MILK}',false,40);
      insert into unconfirmed_prices values ('${DAY}','${VERO}','${MILK}');`);
    expect((await service.productPriceCheck(MILK)).check).toMatchObject({ price: 70 });
    await pg.unsafe('delete from unconfirmed_prices');
    start();
    // trusted, but Vero has no month of prices
    expect(await service.productPriceCheck(MILK)).toEqual({});
  });
});
