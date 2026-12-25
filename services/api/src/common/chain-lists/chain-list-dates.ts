import { sql, type SQL } from 'drizzle-orm';

import { ChainListIssueEnum } from '@smetka/shared-types';
import type { IChainListWarning } from '@smetka/shared-types';

import type { TDrizzleDB } from '../../modules/database/drizzle.provider.js';

/** the site names a list's date once it is more than this many days old, and
 *  the admin warns from this many days on */
export const OLD_LIST_DAYS = 3;
// how far back to look for a chain's last good import
const LOOKBACK_DAYS = 90;
// a printed stamp speaks for the last import only when seen this close to it
// (a probe that keeps failing leaves an old stamp behind)
const STAMP_DAYS = 2;

export interface IChainListRow {
  slug: string;
  /** the last day an import read prices, YYYY-MM-DD (Skopje) */
  read_day: string | null;
  /** the newest date the chain printed on its list, and the day we saw it */
  stamp: string | null;
  stamp_seen: string | null;
}

export interface IChainListDate {
  /** the day the chain's prices are really from, YYYY-MM-DD */
  date: string;
  issue: ChainListIssueEnum;
}

/** whole days from `from` to `to` (both YYYY-MM-DD) */
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** the day a chain's prices are from: its last good import, or the older
 *  date printed on the list it keeps republishing (KAM: a new file every day,
 *  the same list of 9 Dec inside) */
export const chainListDate = (r: IChainListRow): IChainListDate | undefined => {
  if (!r.read_day) return undefined;
  const stampCounts = r.stamp !== null && r.stamp_seen !== null && daysBetween(r.stamp_seen, r.read_day) <= STAMP_DAYS;
  return stampCounts && (r.stamp as string) < r.read_day
    ? { date: r.stamp as string, issue: ChainListIssueEnum.SameList }
    : { date: r.read_day, issue: ChainListIssueEnum.NoList };
};

/** the date to show beside a price, or undefined while the list is recent */
export const oldListDate = (r: IChainListRow, today: string): string | undefined => {
  const list = chainListDate(r);
  return list && daysBetween(list.date, today) > OLD_LIST_DAYS ? list.date : undefined;
};

/** the admin's warning about a chain with nothing new for OLD_LIST_DAYS days */
export const listWarning = (r: IChainListRow, today: string): IChainListWarning | null => {
  const list = chainListDate(r);
  if (!list) return null;
  const days = daysBetween(list.date, today);
  return days >= OLD_LIST_DAYS ? { issue: list.issue, listDate: list.date, days } : null;
};

/** each chain's import record as of `day` (a SQL date; default today, Skopje) */
export const loadChainLists = async (db: TDrizzleDB, day?: SQL): Promise<{ today: string; rows: IChainListRow[] }> => {
  const today = day ?? sql`(now() at time zone 'Europe/Skopje')::date`;
  const rows = await db.execute<IChainListRow & { today: string } & Record<string, unknown>>(sql`
    with d as (select ${today} as d),
    r as (
      select c.chain, c.as_of, c.archive_status, c.parse_status, c.parse_rows, r.started_at,
             (r.started_at at time zone 'Europe/Skopje')::date as day
      from ingest_run_chains c join ingest_runs r on r.id = c.ingest_run_id, d
      where r.started_at >= (d.d - ${LOOKBACK_DAYS}::int)::timestamp at time zone 'Europe/Skopje'
        and r.started_at < (d.d + 1)::timestamp at time zone 'Europe/Skopje'),
    -- a failed download can leave an "ok" parse of nothing behind
    good as (select chain, max(day) as day from r where archive_status = 'ok' and parse_status = 'ok' and parse_rows > 0 group by chain),
    stamped as (select distinct on (chain) chain, left(as_of, 10) as stamp, day from r where as_of is not null order by chain, started_at desc)
    select ch.slug, good.day::text as read_day, stamped.stamp, stamped.day::text as stamp_seen, (select d from d)::text as today
    from chains ch
    left join good on good.chain = ch.slug
    left join stamped on stamped.chain = ch.slug`);
  return { today: rows[0]?.today ?? '', rows: [...rows] };
};

/** chain slug -> the date to show beside its prices, old lists only */
export const loadOldListDates = async (db: TDrizzleDB): Promise<Map<string, string>> => {
  const { today, rows } = await loadChainLists(db);
  const out = new Map<string, string>();
  for (const r of rows) {
    const date = oldListDate(r, today);
    if (date) out.set(r.slug, date);
  }
  return out;
};
