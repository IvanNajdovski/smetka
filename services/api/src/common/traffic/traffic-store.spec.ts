import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { TrafficFilterEnum } from '@smetka/shared-types';
import type { TDrizzleDB } from '../../modules/database/drizzle.provider.js';
import { parseVisitor, TrafficAdminService } from '../../modules/traffic-admin/traffic-admin.service.js';
import { type ITrafficRecord, TrafficStore } from './traffic-store.js';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const hit = (over: Partial<ITrafficRecord> = {}): ITrafficRecord => ({
  ip: '203.0.113.7',
  userAgent: 'curl/8',
  route: 'GET /landing/products',
  refused: false,
  usage: { group: 'listing', units: 60 },
  ...over,
});

describe('parseVisitor', () => {
  it.each([
    [' 203.0.113.7 ', '203.0.113.7'],
    ['2a01:4f8:1:2::9', '2a01:4f8:1:2::/64'],
    ['2a01:4f8:1:2::/64', '2a01:4f8:1:2::/64'],
    ['2a01:4f8:0:0::/64', '2a01:4f8:0:0::/64'],
    ['203.0.113', undefined],
    ['everyone', undefined],
  ])('%s -> %s', (typed, visitor) => expect(parseVisitor(typed)).toBe(visitor));
});

describe('TrafficStore without a database', () => {
  it('warns, never throws, and keeps the counts for the next try', async () => {
    const saved: unknown[] = [];
    let isUp = false;
    const execute = vi.fn(async (query: { queryChunks: unknown[] }) => {
      if (!isUp) throw new Error('down');
      saved.push(...query.queryChunks.filter((c) => typeof c === 'string'));
      return [];
    });
    const db = { execute, transaction: async (fn: (tx: unknown) => Promise<void>) => fn({ execute }) } as unknown as TDrizzleDB;
    const warn = vi.fn();
    const store = new TrafficStore(db, warn);
    store.record(hit());
    await store.sync();
    expect(warn).toHaveBeenCalled();
    expect(store.isBlocked('203.0.113.7', 'curl/8')).toBe(false);
    store.record(hit({ usage: undefined, refused: true }));
    isUp = true;
    await store.sync();
    expect(JSON.parse(saved[0] as string)).toMatchObject([{ requests: 2, refused: 1, listing: 60, browsers: { 'curl/8': 2 } }]);
    expect(await new TrafficStore({ execute: async () => Promise.reject(new Error('down')) } as unknown as TDrizzleDB, warn).today()).toEqual([]);
  });
});

describe.skipIf(!process.env.SAVINGS_TEST_SOCKET)('traffic in Postgres', () => {
  let pg: postgres.Sql;
  let db: TDrizzleDB;
  let admin: TrafficAdminService;

  beforeAll(async () => {
    pg = postgres({ host: process.env.SAVINGS_TEST_SOCKET, database: 'postgres', max: 1, onnotice: () => undefined });
    await pg.unsafe('create schema traffic_spec; set search_path to traffic_spec, public');
    await pg.unsafe(`create table app_users (id uuid primary key); insert into app_users values ('${ADMIN}')`);
    // the real migrations, twice: they promise to be safe to run again
    const drizzleDir = join(import.meta.dirname, '../../../drizzle');
    const migration = ['0123_traffic.sql', '0124_traffic_network.sql'].map((f) => readFileSync(join(drizzleDir, f), 'utf8')).join('\n');
    await pg.unsafe(migration);
    await pg.unsafe(migration);
    db = drizzle(pg) as unknown as TDrizzleDB;
    admin = new TrafficAdminService(db);
  });

  afterAll(async () => {
    await pg.unsafe('drop schema traffic_spec cascade');
    await pg.end();
  });

  const range = { days: 1 as const, sort: 'listing' as const, limit: 20, offset: 0 };

  it('adds up saves, shows the heaviest first and survives a restart', async () => {
    const store = new TrafficStore(db, (m) => expect.unreachable(m));
    for (let i = 0; i < 100; i++) store.record(hit({ asn: 24940 }));
    await store.sync();
    for (let i = 0; i < 70; i++) store.record(hit({ userAgent: 'curl/9' }));
    for (let i = 0; i < 6; i++) store.record(hit({ ip: '198.51.100.9', asn: 6821, userAgent: `Phone ${i}`, usage: { group: 'product', units: 1 }, route: 'GET /landing/products/:id' }));
    await store.sync();

    const page = await admin.visitors(range);
    expect(page.total).toBe(2);
    expect(page.items[0]).toMatchObject({
      visitor: '203.0.113.7', requests: 170, listing: 10_200, days: 1, daysOverLimit: 1, isBlocked: false,
      network: { asn: 24940, name: 'Hetzner Online GmbH', kind: 'hosting' }, // the later requests came without a number
      browsers: [{ userAgent: 'curl/8', client: 'script', requests: 100 }, { userAgent: 'curl/9', client: 'script', requests: 70 }],
    });
    expect(page.filterCounts).toEqual({ suspicious: 1, overLimit: 1, blocked: 0, shared: 1, hosting: 1 });
    // a browser search keeps the visitor's whole total
    expect((await admin.visitors({ ...range, search: 'curl/9' })).items).toMatchObject([{ requests: 170 }]);
    expect((await admin.visitors({ ...range, filter: TrafficFilterEnum.Shared })).items).toMatchObject([{ visitor: '198.51.100.9', network: { name: 'Makedonski Telekom' } }]);
    expect(await admin.routes(1)).toEqual([
      { route: 'GET /landing/products', requests: 170, refused: 0 },
      { route: 'GET /landing/products/:id', requests: 6, refused: 0 },
    ]);
    expect(await new TrafficStore(db, vi.fn()).today()).toContainEqual({ visitor: '203.0.113.7', group: 'listing', used: 10_200 });
  });

  it('blocks one browser or the whole address, until it ends or is lifted', async () => {
    const store = new TrafficStore(db, (m) => expect.unreachable(m));
    const one = await admin.block({ visitor: '198.51.100.9', userAgent: 'Phone 1', days: 1 }, ADMIN);
    await admin.block({ visitor: '2a01:4f8:1:2::5', days: null, note: 'copy' }, ADMIN);
    await store.sync();
    expect(store.isBlocked('198.51.100.9', 'Phone 1')).toBe(true);
    expect(store.isBlocked('198.51.100.9', 'Phone 2')).toBe(false);
    expect(store.isBlocked('2a01:4f8:1:2:ffff::1', 'anything')).toBe(true);
    expect((await admin.visitors({ ...range, filter: TrafficFilterEnum.Blocked })).total).toBe(1);

    await admin.block({ visitor: '2a01:4f8:1:2::5', days: 7 }, ADMIN); // again: replaces it
    expect(await admin.blocks()).toHaveLength(2);
    await admin.unblock(one.id);
    await pg`update traffic_blocks set expires_at = now() - interval '1 minute'`;
    await store.sync();
    expect(store.isBlocked('198.51.100.9', 'Phone 1')).toBe(false);
    expect(store.isBlocked('2a01:4f8:1:2::5', 'x')).toBe(false);
    expect(await admin.blocks()).toEqual([]);
    await expect(admin.unblock(one.id)).rejects.toThrow('No such block');
    await expect(admin.block({ visitor: 'nope', days: 1 }, ADMIN)).rejects.toThrow('Not an IP');
  });

  it('deletes days older than 30', async () => {
    await pg`insert into traffic_visitors (day, visitor) values (current_date - 40, 'old'), (current_date - 20, 'kept')`;
    await new TrafficStore(db, (m) => expect.unreachable(m)).sync();
    const rows = await pg`select visitor from traffic_visitors where visitor in ('old', 'kept')`;
    expect(rows.map((r) => r.visitor as string)).toEqual(['kept']);
  });
});
