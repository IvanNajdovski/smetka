import { sql, type SQL } from 'drizzle-orm';

import { StoreHoursReasonEnum } from '@smetka/shared-types';
import type { IStoreHoursDay } from '@smetka/shared-types';

// the chains' synthetic stores (one national price list): no shop to time
const SYNTHETIC_STORES = ['national', 'online', 'company'];

/** one source's week as JSON: [{weekday, periods: [{opens, closes}]}] */
const week = (source: string): SQL => sql`(
  select jsonb_agg(jsonb_build_object('weekday', d.weekday, 'periods', d.periods) order by d.weekday)
  from (
    select h.weekday,
      coalesce(jsonb_agg(jsonb_build_object('opens', to_char(h.opens, 'HH24:MI'), 'closes', to_char(h.closes, 'HH24:MI'))
               order by h.period) filter (where h.opens is not null), '[]'::jsonb) periods
    from store_opening_hours h where h.store_id = s.id and h.source = ${source}
    group by h.weekday
  ) d)`;

/** every physical store of an enabled chain with its three weeks and why it
 *  needs a person (null = the chain and Google agree), as `store_hours`.
 *  Permanently closed stores only with `includeClosed` (the chain page). */
export const storeHoursCte = (includeClosed = false): SQL => sql`store_hours as (
  select w.*,
    case
      when w.manual is not null then ${StoreHoursReasonEnum.Done}
      -- only days both name: a chain silent on Sunday doesn't disagree
      when exists (select 1 from jsonb_array_elements(w.site) a join jsonb_array_elements(w.google) b
                   on a->'weekday' = b->'weekday' where a->'periods' <> b->'periods') then ${StoreHoursReasonEnum.Differ}
      when w.site is null and w.google is not null then ${StoreHoursReasonEnum.GoogleOnly}
      when w.site is not null and w.google is null then ${StoreHoursReasonEnum.SiteOnly}
      when w.site is null then ${StoreHoursReasonEnum.NoHours}
    end reason
  from (
    select s.id, c.slug, c.name chain_name, s.name, s.address, coalesce(s.town, s.city) town, s.lat, s.lng,
      s.google_place_id, s.business_status, s.business_status_manual, s.locator_only, s.in_mall,
      s.geocode_source, s.geocode_confidence,
      ${week('site')} site, ${week('google')} google, ${week('manual')} manual,
      (select h.raw from store_opening_hours h where h.store_id = s.id and h.source = 'site' limit 1) site_raw,
      (select h.raw from store_opening_hours h where h.store_id = s.id and h.source = 'google' limit 1) google_raw
    from stores s join chains c on c.id = s.chain_id
    where c.enabled and s.external_id not in (${sql.join(SYNTHETIC_STORES.map((x) => sql`${x}`), sql`, `)})
      ${includeClosed ? sql`` : sql`and coalesce(s.business_status, '') <> 'CLOSED_PERMANENTLY'`}
  ) w)`;

export const STORE_HOURS_CTE = storeHoursCte();

/** the reasons a store waits for a person (Done is only a filter) */
export const STORE_HOURS_OPEN = sql`reason in (${StoreHoursReasonEnum.Differ}, ${StoreHoursReasonEnum.GoogleOnly},
  ${StoreHoursReasonEnum.SiteOnly}, ${StoreHoursReasonEnum.NoHours})`;

/** queue order: disagreements first, then one source, then nothing */
export const STORE_HOURS_ORDER = sql`case reason when ${StoreHoursReasonEnum.Differ} then 0
  when ${StoreHoursReasonEnum.GoogleOnly} then 1 when ${StoreHoursReasonEnum.SiteOnly} then 2
  when ${StoreHoursReasonEnum.NoHours} then 3 else 4 end`;

export const toDays = (v: unknown): IStoreHoursDay[] => (Array.isArray(v) ? (v as IStoreHoursDay[]) : []);
