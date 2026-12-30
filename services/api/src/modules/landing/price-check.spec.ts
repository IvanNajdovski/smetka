import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PriceRecordEnum, PriceVerdictEnum } from '@smetka/shared-types';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { PRICE_HISTORY_START } from './landing.constants.js';
import { priceCheckOf, priceHistorySteps, priceRecordOf, type IPriceRun } from './landing.helpers.js';
import { LandingService } from './landing.service.js';

const DAY = '2026-12-22';
const back = (n: number) => new Date(Date.parse(DAY) - n * 86_400_000).toISOString().slice(0, 10);
/** a chain's price on each of the 29 days before today, by days back */
const month = (chainId: string, price: (n: number) => number | undefined) =>
  Array.from({ length: 29 }, (_, i) => ({ chainId, firstDay: back(i + 1), lastDay: back(i + 1), price: price(i + 1) })).filter(
    (h): h is IPriceRun => h.price !== undefined,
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

  it("leaves a new chain's days out of the range, but isn't the lowest if it was cheaper", () => {
    const today = [{ chainId: 'a', price: 70 }, { chainId: 'new', price: 75 }];
    const check = priceCheckOf(DAY, today, [...month('a', () => 80), ...month('new', (n) => (n < 5 ? 50 : undefined))]);
    expect(check).toMatchObject({ low: 70, verdict: PriceVerdictEnum.Good });
  });
});

describe('priceRecordOf', () => {
  /** runs given as [price, first day back, last day back] */
  const runs = (chainId: string, ...of: [number, number, number][]): IPriceRun[] =>
    of.map(([price, from, to]) => ({ chainId, price, firstDay: back(from), lastDay: back(to) }));
  const record = (price: number, history: IPriceRun[], day = DAY) => priceRecordOf(day, [{ chainId: 'a', price }], history);

  it.each([
    ['a month', runs('a', [60, 116, 40], [80, 39, 1]), 70, { kind: PriceRecordEnum.Lowest, months: 1, usual: 80 }],
    ['two months', runs('a', [60, 116, 70], [80, 69, 1]), 70, { kind: PriceRecordEnum.Lowest, months: 2, usual: 80 }],
    ['three months', runs('a', [60, 116, 100], [80, 99, 1]), 70, { kind: PriceRecordEnum.Lowest, months: 3, usual: 80 }],
    ['the whole archive', runs('a', [80, 116, 1]), 70, { kind: PriceRecordEnum.Lowest, since: PRICE_HISTORY_START, usual: 80 }],
    ['the highest too', runs('a', [95, 116, 70], [80, 69, 1]), 90, { kind: PriceRecordEnum.Highest, months: 2, usual: 80 }],
    ['the highest of all', runs('a', [80, 116, 1]), 90, { kind: PriceRecordEnum.Highest, since: PRICE_HISTORY_START, usual: 80 }],
  ])('names the longest time: %s', (_name, history, price, expected) => {
    expect(record(price, history)).toEqual(expected);
  });

  it('says nothing for a price that has not moved, or only a little', () => {
    expect(record(80, runs('a', [80, 116, 1]))).toBeUndefined();
    expect(record(79, runs('a', [80, 116, 1]))).toBeUndefined();
    expect(record(81, runs('a', [80, 116, 1]))).toBeUndefined();
  });

  it('goes on once the price is the usual one of the shorter times', () => {
    // down 40 days ago and stayed: usual for the month, still the lowest of three
    expect(record(60, runs('a', [80, 116, 41], [60, 40, 1]))).toMatchObject({ since: PRICE_HISTORY_START });
  });

  it('counts a chain only in the times it has prices for', () => {
    // priced for 50 days: enough for a month and two, not for three
    expect(record(70, runs('a', [80, 50, 1]))).toMatchObject({ months: 2 });
    // ten missing days in the archive don't take a chain out
    expect(record(70, runs('a', [80, 116, 60], [80, 49, 1]))).toMatchObject({ since: PRICE_HISTORY_START });
    // another chain was cheaper before and is out today: not the lowest anywhere, nor a high
    expect(record(70, [...runs('a', [80, 116, 1]), ...runs('b', [65, 116, 1])])).toBeUndefined();
  });

  it('is never the lowest of a time any chain was cheaper in, however short its history', () => {
    // 7Days bake rolls, 2026-12-29: 35 today, 29 at a chain first seen 40 days ago
    const history = [...runs('a', [50, 116, 1]), ...runs('b', [29, 40, 20], [50, 19, 1])];
    expect(record(35, history)).toBeUndefined();
    expect(record(35, [...runs('a', [50, 116, 1]), ...runs('b', [29, 40, 31], [50, 30, 1])])).toMatchObject({ months: 1 });
    // the same for "lowest in 30 days": b is priced on too few of them to count
    const month = [...runs('a', [50, 116, 1]), ...runs('b', [29, 12, 8])];
    expect(priceCheckOf(DAY, [{ chainId: 'a', price: 35 }], month)?.verdict).toBe(PriceVerdictEnum.Good);
  });

  it('offers six and twelve months only when the archive is that long', () => {
    const at = (day: string) => {
      const first = { chainId: 'a', price: 60, firstDay: PRICE_HISTORY_START, lastDay: '2026-09-10' };
      const rest = { chainId: 'a', price: 80, firstDay: '2026-09-11', lastDay: back(-1000) };
      return record(70, [first, rest], day);
    };
    expect(at('2027-02-20')).toMatchObject({ months: 3 });
    expect(at('2027-03-20')).toMatchObject({ months: 6 });
    expect(at('2027-09-20')).toMatchObject({ months: 12 });
  });
});

describe('priceHistorySteps', () => {
  const run = (price: number, from: number, to: number) => ({ price, firstDay: back(from), lastDay: back(to) });

  it('joins runs at one price and ends with today', () => {
    expect(priceHistorySteps(DAY, 80, [run(70, 40, 21), run(80, 20, 11), run(80, 10, 1)])).toEqual([
      { price: 70, from: back(40), to: back(21) },
      { price: 80, from: back(20), to: DAY },
    ]);
  });

  it('carries a price over a short gap, or any gap it is the same after', () => {
    expect(priceHistorySteps(DAY, undefined, [run(70, 40, 30), run(80, 15, 1)])[0]).toEqual({ price: 70, from: back(40), to: back(16) });
    expect(priceHistorySteps(DAY, undefined, [run(70, 60, 50), run(70, 10, 1)])).toEqual([{ price: 70, from: back(60), to: back(1) }]);
  });

  it('leaves a longer gap open', () => {
    expect(priceHistorySteps(DAY, undefined, [run(70, 40, 30), run(80, 14, 1)])[0].to).toBe(back(30));
    expect(priceHistorySteps(DAY, undefined, [])).toEqual([]);
  });
});

const id = (n: number) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const [MILK, KAM, VERO, OFF, BREAD, HELD] = [1, 2, 3, 4, 5, 6].map(id);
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
      create table chains(id uuid primary key, enabled boolean, slug text, name text, logo_url text);
      create table gold_price_history(gold_product_id uuid, chain_id uuid, price float8, first_day date, last_day date);
      create table gold_chain_prices(day date, chain_id uuid, gold_product_id uuid, second_class boolean, price float8, short_dated boolean default false, reduced boolean default false);
      create table unconfirmed_prices(day date, chain_id uuid, gold_product_id uuid);
      insert into gold_products values ('${MILK}','released',null);
      insert into chains values ('${KAM}',true,'kam','KAM',null),('${VERO}',true,'vero','Vero',null),('${OFF}',false,'off','Off',null);`);
  });

  afterAll(async () => {
    await pg.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await pg.end();
  });

  // KAM: 80 for two months, 60 before that; 70 today. A chain that is off had 10
  // answers are kept in memory, so changed prices need a new service
  const start = () => (service = new LandingService(drizzle(pg) as TDrizzleDB));

  beforeEach(async () => {
    start();
    await pg.unsafe(`
      delete from gold_price_history; delete from gold_chain_prices; delete from unconfirmed_prices;
      insert into gold_price_history values ('${MILK}','${KAM}',60,'${back(116)}','${back(65)}'),
        ('${MILK}','${KAM}',80,'${back(64)}','${DAY}'),('${MILK}','${OFF}',10,'${back(116)}','${back(1)}');
      insert into gold_chain_prices values ('${DAY}','${KAM}','${MILK}',false,70),('${DAY}','${KAM}','${MILK}',true,20);`);
  });

  it('sets today against the kept history, today itself from the day\'s prices', async () => {
    expect(await service.productPriceCheck(MILK)).toEqual({
      check: {
        day: DAY, days: 30, price: 70, low: 70, high: 80, usual: 80, verdict: PriceVerdictEnum.Lowest,
        record: { kind: PriceRecordEnum.Lowest, months: 2, usual: 80 },
      },
    });
  });

  it('answers for several at once, leaves out one it knows nothing about, and keeps the answers', async () => {
    await pg.unsafe(`
      insert into gold_products values ('${BREAD}','released',null),('${HELD}','pending',null);
      insert into gold_price_history values ('${BREAD}','${VERO}',40,'${back(116)}','${back(1)}'),
        ('${HELD}','${VERO}',40,'${back(116)}','${back(1)}');
      insert into gold_chain_prices values ('${DAY}','${VERO}','${BREAD}',false,48),('${DAY}','${VERO}','${HELD}',false,30);`);
    const unknown = '00000000-0000-4000-8000-000000000000';
    const { checks } = await service.productPriceChecks([MILK, BREAD, HELD, unknown, MILK]);
    expect(Object.keys(checks).sort()).toEqual([MILK, BREAD].sort());
    expect(checks[MILK]).toMatchObject({ price: 70, usual: 80, verdict: PriceVerdictEnum.Lowest });
    expect(checks[BREAD]).toMatchObject({ price: 48, usual: 40, verdict: PriceVerdictEnum.High, record: { kind: PriceRecordEnum.Highest } });
    await pg.unsafe('delete from gold_price_history');
    expect(await service.productPriceChecks([MILK, BREAD])).toEqual({ checks });
  });

  it("gives the graph each chain's steps, cheapest today first", async () => {
    await pg.unsafe(`insert into gold_price_history values ('${MILK}','${VERO}',50,'${back(90)}','${back(80)}')`);
    const history = await service.productPriceHistory(MILK);
    expect(history.day).toBe(DAY);
    expect(history.chains.map((c) => c.chain.slug)).toEqual(['kam', 'vero']);
    expect(history.chains[0].steps).toEqual([
      { price: 60, from: back(116), to: back(65) },
      { price: 80, from: back(64), to: back(1) },
      { price: 70, from: DAY, to: DAY },
    ]);
    expect((await service.productPriceHistory(HELD)).chains).toEqual([]);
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
