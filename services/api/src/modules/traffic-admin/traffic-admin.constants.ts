import { TRAFFIC_SHARED_BROWSERS, TrafficFilterEnum, TrafficReasonEnum } from '@smetka/shared-types';

import { APP_PATTERN, CRAWLER_PATTERN, SCRIPT_PATTERN } from '../../common/traffic/client-kind.helpers.js';
import { DAILY_LIMITS } from '../../common/traffic/daily-usage.helpers.js';
import { HOSTING_ASNS } from '../../common/traffic/network.helpers.js';

/** refusals in the range before they count: a page left open gets a few */
const MANY_REFUSED = 20;
/** the share of a daily limit that's much for a script (a home page visit
 *  takes 2.5% of the listing limit, and the app names itself), and for anyone */
const SCRIPT_SHARE = 0.1;
const HEAVY_SHARE = 0.5;

/** a day's row (`t`) past this share of any daily limit */
const pastShare = (share: number) =>
  `(t.listing > ${DAILY_LIMITS.listing * share} or t.product > ${DAILY_LIMITS.product * share}
    or t.price_check > ${DAILY_LIMITS['price-check'] * share} or t.barcode > ${DAILY_LIMITS.barcode * share})`;

const pgPattern = (re: RegExp) => `'${re.source.replace(/\\b/g, '\\y')}'`;
/** clientOf() saying Script, for the user agent `ua` */
export const IS_SCRIPT_SQL = `(ua ~* ${pgPattern(SCRIPT_PATTERN)} and ua !~ ${pgPattern(APP_PATTERN)} and ua !~* ${pgPattern(CRAWLER_PATTERN)})`;
const HOSTING = `in (${HOSTING_ASNS.join(',')})`;

/** a day's requests from scripts */
export const DAY_SCRIPT_REQUESTS_SQL = `(select coalesce(sum(n::int), 0) from jsonb_each_text(t.browsers) e(ua, n) where ${IS_SCRIPT_SQL})`;
/** percent of the daily limit a day came closest to */
export const DAY_LIMIT_PERCENT_SQL = `round(100.0 * greatest(t.listing / ${DAILY_LIMITS.listing}.0, t.product / ${DAILY_LIMITS.product}.0,
  t.price_check / ${DAILY_LIMITS['price-check']}.0, t.barcode / ${DAILY_LIMITS.barcode}.0))::int`;

/** per day row, before the range is summed */
export const DAY_OVER_SQL = pastShare(1);
export const DAY_HEAVY_SQL = pastShare(HEAVY_SHARE);
export const DAY_AUTOMATED_SQL = `(${pastShare(SCRIPT_SHARE)} and (coalesce(t.asn ${HOSTING}, false)
  or 2 * ${DAY_SCRIPT_REQUESTS_SQL} >= t.requests))`;

/** per visitor (`v`) */
export const REASON_SQL: Record<TrafficReasonEnum, string> = {
  [TrafficReasonEnum.OverLimit]: 'v.days_over > 0',
  [TrafficReasonEnum.Refused]: `v.refused >= ${MANY_REFUSED}`,
  [TrafficReasonEnum.Automated]: 'v.automated',
  // many browsers: a mobile carrier's customers add up on one address
  [TrafficReasonEnum.Heavy]: `v.heavy and v.days_over = 0 and v.browser_count < ${TRAFFIC_SHARED_BROWSERS}`,
};
export const REASONS = Object.values(TrafficReasonEnum);

export const FILTER_SQL: Record<TrafficFilterEnum, string> = {
  [TrafficFilterEnum.Suspicious]: `not v.is_blocked and (${REASONS.map((r) => `(${REASON_SQL[r]})`).join(' or ')})`,
  [TrafficFilterEnum.OverLimit]: 'v.days_over > 0',
  [TrafficFilterEnum.Blocked]: 'v.is_blocked',
  [TrafficFilterEnum.Shared]: `v.browser_count >= ${TRAFFIC_SHARED_BROWSERS}`,
  [TrafficFilterEnum.Hosting]: `v.asn ${HOSTING}`,
};
