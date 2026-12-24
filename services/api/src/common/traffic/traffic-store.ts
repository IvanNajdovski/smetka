import { sql } from 'drizzle-orm';

import type { TDrizzleDB } from '../../modules/database/drizzle.provider.js';
import { type TDailyGroup, visitorOf } from './daily-usage.helpers.js';

/** how often counts are saved and blocks are read again */
export const SYNC_EVERY_MS = 60_000;
/** the privacy page's promise for server records */
const KEEP_DAYS = 30;
const MAX_BROWSERS = 20;
/** counts kept while the database is away; past this, new visitors are dropped */
const MAX_PENDING = 20_000;
const DAY_MS = 24 * 60 * 60_000;

const GROUP_COLUMN: Record<TDailyGroup, 'listing' | 'product' | 'price_check' | 'barcode'> = {
  listing: 'listing',
  product: 'product',
  'price-check': 'price_check',
  barcode: 'barcode',
};

export interface ITrafficRecord {
  ip: string;
  asn?: number;
  userAgent: string;
  route: string;
  refused: boolean;
  usage?: { group: TDailyGroup; units: number };
}

interface IVisitorRow {
  day: string;
  visitor: string;
  asn?: number;
  requests: number;
  refused: number;
  listing: number;
  product: number;
  price_check: number;
  barcode: number;
  browsers: Record<string, number>;
}

interface IRouteRow {
  day: string;
  route: string;
  requests: number;
  refused: number;
}

const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);
const blockKey = (visitor: string, userAgent: string | null) => JSON.stringify([visitor, userAgent]);

/** The public API's traffic, in the database for Admin > Traffic: counts are
 *  gathered in memory and saved every minute, and the admin's blocks are read
 *  back at the same time. Nothing here may fail a visitor's request, so
 *  without the database (or migration 0123) it only warns, keeps the last
 *  known blocks and tries again. */
export class TrafficStore {
  private visitors = new Map<string, IVisitorRow>();
  private routes = new Map<string, IRouteRow>();
  private blocks = new Set<string>();
  private cleanedDay = '';
  private syncing?: Promise<void>;

  constructor(
    private readonly db: Pick<TDrizzleDB, 'execute' | 'transaction'>,
    private readonly warn: (message: string) => void,
    private readonly now: () => number = Date.now,
  ) {}

  isBlocked(ip: string, userAgent: string): boolean {
    if (!this.blocks.size) return false;
    const visitor = visitorOf(ip);
    return this.blocks.has(blockKey(visitor, null)) || this.blocks.has(blockKey(visitor, userAgent));
  }

  record({ ip, asn, userAgent, route, refused, usage }: ITrafficRecord): void {
    const day = dayOf(this.now());
    const visitor = visitorOf(ip);
    const key = `${day} ${visitor}`;
    let v = this.visitors.get(key);
    if (!v && this.visitors.size < MAX_PENDING) {
      v = { day, visitor, requests: 0, refused: 0, listing: 0, product: 0, price_check: 0, barcode: 0, browsers: {} };
      this.visitors.set(key, v);
    }
    if (v) {
      if (asn) v.asn = asn;
      v.requests += 1;
      if (refused) v.refused += 1;
      if (usage) v[GROUP_COLUMN[usage.group]] += usage.units;
      if (Object.hasOwn(v.browsers, userAgent)) v.browsers[userAgent] += 1;
      else if (Object.keys(v.browsers).length < MAX_BROWSERS) v.browsers = { ...v.browsers, [userAgent]: 1 };
    }
    const routeKey = `${day} ${route}`;
    const r = this.routes.get(routeKey) ?? { day, route: route.slice(0, 160), requests: 0, refused: 0 };
    r.requests += 1;
    if (refused) r.refused += 1;
    this.routes.set(routeKey, r);
  }

  /** what today's visitors already took, for the daily limits after a restart */
  async today(): Promise<{ visitor: string; group: TDailyGroup; used: number }[]> {
    try {
      const rows = await this.db.execute<{ visitor: string } & Record<string, number>>(sql`
        select visitor, listing, product, price_check, barcode from traffic_visitors where day = ${dayOf(this.now())}::date`);
      return [...rows].flatMap((r) =>
        (Object.entries(GROUP_COLUMN) as [TDailyGroup, string][])
          .map(([group, column]) => ({ visitor: r.visitor, group, used: Number(r[column]) }))
          .filter((u) => u.used > 0),
      );
    } catch (err) {
      this.warn(`today's counts not read: ${(err as Error).message.slice(0, 200)}`);
      return [];
    }
  }

  /** saves the counts, reads the blocks; never throws, one at a time */
  sync(): Promise<void> {
    this.syncing ??= this.run().finally(() => (this.syncing = undefined));
    return this.syncing;
  }

  private async run(): Promise<void> {
    const visitors = this.visitors;
    const routes = this.routes;
    this.visitors = new Map();
    this.routes = new Map();
    try {
      await this.save([...visitors.values()], [...routes.values()]);
    } catch (err) {
      this.putBack(visitors, routes);
      this.warn(`counts not saved, trying again in a minute: ${(err as Error).message.slice(0, 200)}`);
    }
    try {
      const rows = await this.db.execute<{ visitor: string; user_agent: string | null }>(sql`
        select visitor, user_agent from traffic_blocks where expires_at is null or expires_at > now()`);
      this.blocks = new Set([...rows].map((b) => blockKey(b.visitor, b.user_agent)));
      await this.clean();
    } catch (err) {
      this.warn(`blocks not read, keeping the last ones: ${(err as Error).message.slice(0, 200)}`);
    }
  }

  private async save(visitors: IVisitorRow[], routes: IRouteRow[]): Promise<void> {
    if (!routes.length) return;
    // both or neither, so a retry never counts twice
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`
        insert into traffic_visitors as t (day, visitor, asn, requests, refused, listing, product, price_check, barcode, browsers, last_seen)
        select day, visitor, asn, requests, refused, listing, product, price_check, barcode, browsers, now()
        from jsonb_to_recordset(${JSON.stringify(visitors)}::text::jsonb) as r(
          day date, visitor text, asn int, requests int, refused int, listing int, product int, price_check int, barcode int, browsers jsonb)
        on conflict (day, visitor) do update set
          asn = coalesce(excluded.asn, t.asn),
          requests = t.requests + excluded.requests,
          refused = t.refused + excluded.refused,
          listing = t.listing + excluded.listing,
          product = t.product + excluded.product,
          price_check = t.price_check + excluded.price_check,
          barcode = t.barcode + excluded.barcode,
          browsers = (
            select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (
              select k, sum(v::int) as n
              from (select * from jsonb_each_text(t.browsers) union all select * from jsonb_each_text(excluded.browsers)) b(k, v)
              group by k order by n desc, k limit ${sql.raw(String(MAX_BROWSERS))}
            ) top),
          last_seen = now()`);
      await tx.execute(sql`
        insert into traffic_routes as t (day, route, requests, refused)
        select day, route, requests, refused
        from jsonb_to_recordset(${JSON.stringify(routes)}::text::jsonb) as r(day date, route text, requests int, refused int)
        on conflict (day, route) do update set requests = t.requests + excluded.requests, refused = t.refused + excluded.refused`);
    });
  }

  // counts that came in while the save was failing are added on top
  private putBack(visitors: Map<string, IVisitorRow>, routes: Map<string, IRouteRow>): void {
    for (const [key, n] of this.visitors) {
      const o = visitors.get(key);
      if (!o) {
        if (visitors.size < MAX_PENDING) visitors.set(key, n);
        continue;
      }
      for (const c of ['requests', 'refused', 'listing', 'product', 'price_check', 'barcode'] as const) o[c] += n[c];
      o.asn = n.asn ?? o.asn;
      const browsers = { ...o.browsers };
      for (const [ua, c] of Object.entries(n.browsers)) browsers[ua] = (browsers[ua] ?? 0) + c;
      o.browsers = browsers;
    }
    for (const [key, n] of this.routes) {
      const o = routes.get(key);
      if (o) {
        o.requests += n.requests;
        o.refused += n.refused;
      } else routes.set(key, n);
    }
    this.visitors = visitors;
    this.routes = routes;
  }

  private async clean(): Promise<void> {
    const day = dayOf(this.now());
    if (day === this.cleanedDay) return;
    const oldest = dayOf(this.now() - (KEEP_DAYS - 1) * DAY_MS);
    await this.db.execute(sql`delete from traffic_visitors where day < ${oldest}::date`);
    await this.db.execute(sql`delete from traffic_routes where day < ${oldest}::date`);
    await this.db.execute(sql`delete from traffic_blocks where expires_at < now()`);
    this.cleanedDay = day;
  }
}
