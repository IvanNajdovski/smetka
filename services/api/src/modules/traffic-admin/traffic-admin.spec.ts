import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { TrafficClientEnum, TrafficFilterEnum, TrafficReasonEnum as R } from '@smetka/shared-types';

import { clientOf } from '../../common/traffic/client-kind.helpers.js';
import { HOSTING_ASNS } from '../../common/traffic/network.helpers.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { IS_SCRIPT_SQL } from './traffic-admin.constants.js';
import { TrafficAdminService } from './traffic-admin.service.js';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36';
const TELEKOM = 6821;

type TDay = Partial<Record<'refused' | 'listing' | 'product' | 'price_check' | 'barcode' | 'asn', number>> & { browsers?: Record<string, number>; day?: number };
const VISITORS: [string, TDay[], R[]][] = [
  ['shopper', [{ listing: 900, product: 30, refused: 3 }], []],
  // the app before it named itself: a script by name, but a shopper's amount
  ['old app', [{ listing: 400, product: 12, browsers: { 'okhttp/4.9.2': 27 } }], []],
  ['script', [{ product: 200, browsers: { 'python-requests/2.31': 200 } }], [R.Automated]],
  ['mostly a person', [{ product: 200, browsers: { [CHROME]: 190, 'curl/8.5.0': 10 } }], []],
  ['google', [{ product: 200, browsers: { 'Mozilla/5.0 (compatible; Googlebot/2.1)': 200 } }], []],
  ['server', [{ listing: 2_000, asn: HOSTING_ASNS[0] }], [R.Automated]],
  ['knocking', [{ refused: 25 }], [R.Refused]],
  ['heavy', [{ listing: 6_000, asn: TELEKOM }], [R.Heavy]],
  // half the limit over two days is not half of it in one
  ['two days', [{ listing: 3_000 }, { listing: 3_000, day: 1 }], []],
  ['carrier', [{ listing: 6_000, browsers: { a: 1, b: 1, c: 1, d: 1, e: 1 } }], []],
  ['over', [{ listing: 12_000 }], [R.OverLimit]],
  ['blocked', [{ listing: 12_000 }], [R.OverLimit]],
];

// on a real Postgres with temporary tables (SAVINGS_TEST_SOCKET, see the root CLAUDE.md)
describe.skipIf(!process.env.SAVINGS_TEST_SOCKET)('suspicious visitors in Postgres', () => {
  let pg: ReturnType<typeof postgres>;
  let service: TrafficAdminService;

  beforeAll(async () => {
    pg = postgres({ host: process.env.SAVINGS_TEST_SOCKET, database: 'postgres', max: 1, onnotice: () => undefined });
    await pg.unsafe(`
      create temp table traffic_visitors(day date, visitor text, requests int, refused int, listing int, product int,
        price_check int, barcode int, browsers jsonb, last_seen timestamptz, asn int);
      create temp table traffic_blocks(visitor text, expires_at timestamptz);
      insert into traffic_blocks values ('blocked', null);`);
    let minutes = 0;
    for (const [visitor, days] of VISITORS)
      for (const d of days) {
        const browsers = d.browsers ?? { [CHROME]: 50 };
        const requests = Object.values(browsers).reduce((a, b) => a + b, 0);
        minutes += 1;
        await pg`insert into traffic_visitors select (now() at time zone 'utc')::date - ${d.day ?? 0}::int, ${visitor}, ${requests}, ${d.refused ?? 0},
          ${d.listing ?? 0}, ${d.product ?? 0}, ${d.price_check ?? 0}, ${d.barcode ?? 0}, ${pg.json(browsers)}, now() - ${minutes}::int * interval '1 minute', ${d.asn ?? null}::int`;
      }
    service = new TrafficAdminService(drizzle(pg) as unknown as TDrizzleDB);
  });
  afterAll(() => pg.end());

  const list = (filter?: string) => service.visitors({ days: 7, sort: 'last_seen', filter, limit: 50, offset: 0 });

  it('says why, and leaves shoppers alone', async () => {
    const { items } = await list();
    expect(Object.fromEntries(items.map((v) => [v.visitor, v.reasons]))).toEqual(Object.fromEntries(VISITORS.map(([v, , reasons]) => [v, reasons])));
  });

  it('shows the numbers behind it: each day, its closest limit, the scripts', async () => {
    const { items } = await list();
    const of = (visitor: string) => items.find((v) => v.visitor === visitor)!;
    expect(of('over').daily).toEqual([expect.objectContaining({ listing: 12_000, limitPercent: 120 })]);
    expect(of('two days').daily.map((d) => [d.listing, d.limitPercent])).toEqual([[3_000, 30], [3_000, 30]]);
    expect(of('two days').daily[0].day > of('two days').daily[1].day).toBe(true);
    expect([of('script').scriptPercent, of('mostly a person').scriptPercent, of('google').scriptPercent]).toEqual([100, 5, 0]);
  });

  it('filters and counts them without the blocked, last seen first', async () => {
    const { items, total, filterCounts } = await list(TrafficFilterEnum.Suspicious);
    expect(items.map((v) => v.visitor)).toEqual(['script', 'server', 'knocking', 'heavy', 'over']);
    expect([total, filterCounts.suspicious]).toEqual([5, 5]);
  });

  it.each(['okhttp/4.12.0', 'SmetkaApp/1.0 okhttp', 'curl-bot/1.0', 'Mozilla HeadlessChrome/143', 'botany java/1.8', CHROME, ''])(
    'reads "%s" in SQL as clientOf does',
    async (ua) => {
      const [row] = await pg.unsafe(`select ${IS_SCRIPT_SQL} as script from (select $1::text as ua) x`, [ua]);
      expect(row.script).toBe(clientOf(ua) === TrafficClientEnum.Script);
    },
  );
});
