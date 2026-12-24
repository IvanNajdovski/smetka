import { isIP } from 'node:net';

import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'drizzle-orm';

import { TrafficFilterEnum } from '@smetka/shared-types';
import type { IAdminPage, ITrafficBlock, ITrafficDay, ITrafficRoute, ITrafficVisitor, TrafficReasonEnum } from '@smetka/shared-types';
import type { TCreateTrafficBlockInput, TTrafficVisitorsQuery } from '@smetka/validation';
import { escapeLike, filterCountColumns, parseFilterKeys, splitCounts, whereAll } from '../../common/search/admin-search.helpers.js';
import { clientOf } from '../../common/traffic/client-kind.helpers.js';
import { networkOf } from '../../common/traffic/network.helpers.js';
import { visitorOf } from '../../common/traffic/daily-usage.helpers.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { DAY_AUTOMATED_SQL, DAY_HEAVY_SQL, DAY_LIMIT_PERCENT_SQL, DAY_OVER_SQL, DAY_SCRIPT_REQUESTS_SQL, FILTER_SQL, REASON_SQL, REASONS } from './traffic-admin.constants.js';

const ROUTES_SHOWN = 30;

type TVisitorRow = {
  visitor: string;
  asn: number | null;
  requests: number;
  refused: number;
  listing: number;
  product: number;
  price_check: number;
  barcode: number;
  browsers: Record<string, number>;
  days: number;
  days_over: number;
  last_seen: string;
  is_blocked: boolean;
  reasons: TrafficReasonEnum[];
  script_requests: number;
  daily: ITrafficDay[];
};

type TBlockRow = {
  id: string;
  visitor: string;
  user_agent: string | null;
  note: string | null;
  created_at: string;
  expires_at: string | null;
};

const toBlock = (r: TBlockRow): ITrafficBlock => ({
  id: r.id,
  visitor: r.visitor,
  userAgent: r.user_agent,
  note: r.note,
  createdAt: new Date(r.created_at).toISOString(),
  expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
});

/** the visitor an address counts as: an IP, or a /64 as the list shows it */
export const parseVisitor = (typed: string): string | undefined => {
  const ip = typed.trim().replace(/::\/64$/, '::');
  return isIP(ip) ? visitorOf(ip) : undefined;
};

// UTC days, today included, as common/traffic/traffic-store.ts writes them
const since = (days: number) => sql`((now() at time zone 'utc')::date - ${days - 1}::int)`;

// Admin > Traffic: the public API's visitors and routes from the counts it
// saves every minute, and the blocks it reads back as often
@Injectable()
export class TrafficAdminService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async visitors(q: TTrafficVisitorsQuery): Promise<IAdminPage<ITrafficVisitor, TrafficFilterEnum>> {
    const filters = parseFilterKeys(q.filter, Object.values(TrafficFilterEnum));
    const term = (q.search ?? '').trim();
    const where = whereAll(filters.map((f) => sql.raw(FILTER_SQL[f])));
    const like = `%${escapeLike(term)}%`;
    const v = sql`
      with v as (
        select t.visitor, (array_agg(t.asn order by t.day desc) filter (where t.asn is not null))[1] as asn, sum(t.requests)::int as requests, sum(t.refused)::int as refused, sum(t.listing)::int as listing,
          sum(t.product)::int as product, sum(t.price_check)::int as price_check, sum(t.barcode)::int as barcode,
          count(*)::int as days, max(t.last_seen) as last_seen,
          (count(*) filter (where ${sql.raw(DAY_OVER_SQL)}))::int as days_over,
          sum(${sql.raw(DAY_SCRIPT_REQUESTS_SQL)})::int as script_requests,
          bool_or(${sql.raw(DAY_HEAVY_SQL)}) as heavy, bool_or(${sql.raw(DAY_AUTOMATED_SQL)}) as automated,
          (select count(distinct k)::int from traffic_visitors b, jsonb_object_keys(b.browsers) k
           where b.visitor = t.visitor and b.day >= ${since(q.days)}) as browser_count,
          exists (select 1 from traffic_blocks b where b.visitor = t.visitor and (b.expires_at is null or b.expires_at > now())) as is_blocked
        from traffic_visitors t
        where t.day >= ${since(q.days)}
        ${term ? sql`and t.visitor in (
          select visitor from traffic_visitors where day >= ${since(q.days)} and (visitor ilike ${like} or browsers::text ilike ${like}))` : sql``}
        group by t.visitor
      )`;
    const [rows, [counts]] = await Promise.all([
      this.db.execute<TVisitorRow>(sql`
        ${v}
        select v.*, array_remove(array[${sql.raw(REASONS.map((k) => `case when ${REASON_SQL[k]} then '${k}' end`).join(', '))}], null) as reasons, (
          select json_agg(json_build_object('day', t.day, 'requests', t.requests, 'refused', t.refused, 'listing', t.listing, 'product', t.product,
            'priceCheck', t.price_check, 'barcode', t.barcode, 'limitPercent', ${sql.raw(DAY_LIMIT_PERCENT_SQL)}) order by t.day desc)
          from traffic_visitors t where t.visitor = v.visitor and t.day >= ${since(q.days)}) as daily, (
          select jsonb_object_agg(k, n) from (
            select k, sum(c::int)::int as n from traffic_visitors b, jsonb_each_text(b.browsers) e(k, c)
            where b.visitor = v.visitor and b.day >= ${since(q.days)} group by k order by n desc limit 20
          ) top) as browsers
        from v ${where}
        order by ${sql.identifier(q.sort)} desc, v.requests desc, v.visitor
        limit ${q.limit} offset ${q.offset}`),
      this.db.execute<Record<string, number>>(sql`${v} select ${filterCountColumns(FILTER_SQL)} from v ${where}`),
    ]);
    return {
      items: [...rows].map((r) => ({
        visitor: r.visitor,
        network: r.asn ? networkOf(r.asn) : undefined,
        requests: r.requests,
        refused: r.refused,
        listing: r.listing,
        product: r.product,
        priceCheck: r.price_check,
        barcode: r.barcode,
        browsers: Object.entries(r.browsers ?? {})
          .map(([userAgent, requests]) => ({ userAgent, client: clientOf(userAgent), requests }))
          .sort((a, b) => b.requests - a.requests),
        days: r.days,
        daysOverLimit: r.days_over,
        reasons: r.reasons,
        scriptPercent: r.requests ? Math.round((100 * r.script_requests) / r.requests) : 0,
        daily: r.daily,
        lastSeen: new Date(r.last_seen).toISOString(),
        isBlocked: r.is_blocked,
      })),
      ...splitCounts<TrafficFilterEnum>(counts),
    };
  }

  async routes(days: number): Promise<ITrafficRoute[]> {
    const rows = await this.db.execute<{ route: string; requests: number; refused: number }>(sql`
      select route, sum(requests)::int as requests, sum(refused)::int as refused
      from traffic_routes where day >= ${since(days)}
      group by route order by 2 desc, route limit ${ROUTES_SHOWN}`);
    return [...rows].map(({ route, requests, refused }) => ({ route, requests, refused }));
  }

  /** active blocks, newest first */
  async blocks(): Promise<ITrafficBlock[]> {
    const rows = await this.db.execute<TBlockRow>(sql`
      select id, visitor, user_agent, note, created_at, expires_at from traffic_blocks
      where expires_at is null or expires_at > now() order by created_at desc, id`);
    return [...rows].map(toBlock);
  }

  /** blocks an address, or one browser on it; blocking it again replaces the
   *  length and note */
  async block(body: TCreateTrafficBlockInput, actorId: string): Promise<ITrafficBlock> {
    const visitor = parseVisitor(body.visitor);
    if (!visitor) throw new BadRequestException('Not an IP address');
    const expires = body.days === null ? sql`null` : sql`now() + make_interval(days => ${body.days}::int)`;
    const [row] = await this.db.execute<TBlockRow>(sql`
      insert into traffic_blocks (visitor, user_agent, note, created_by, expires_at)
      values (${visitor}, ${body.userAgent ?? null}, ${body.note || null}, ${actorId}, ${expires})
      on conflict (visitor, coalesce(user_agent, '')) do update set
        note = excluded.note, created_by = excluded.created_by, created_at = now(), expires_at = excluded.expires_at
      returning id, visitor, user_agent, note, created_at, expires_at`);
    return toBlock(row);
  }

  async unblock(id: string): Promise<void> {
    const rows = await this.db.execute(sql`delete from traffic_blocks where id = ${id} returning id`);
    if (![...rows].length) throw new NotFoundException('No such block');
  }
}
