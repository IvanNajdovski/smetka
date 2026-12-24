import { TrafficNetworkKindEnum, TrafficReasonEnum } from '@smetka/shared-types';
import type { ITrafficDay, ITrafficVisitor } from '@smetka/shared-types';

/** "12 Dec" for a UTC day (yyyy-mm-dd) */
export const dayLabel = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** the day that came closest to a limit */
export const peakDay = (daily: ITrafficDay[]): ITrafficDay | undefined =>
  daily.reduce<ITrafficDay | undefined>((best, d) => (!best || d.limitPercent > best.limitPercent ? d : best), undefined);

const REASON_TEXT: Record<TrafficReasonEnum, (v: ITrafficVisitor, peak: string) => string> = {
  [TrafficReasonEnum.OverLimit]: (v, peak) =>
    `Passed a daily limit${v.days > 1 ? ` on ${v.daysOverLimit} of ${v.days} days` : ''}: ${peak}. A shopper doesn't get near it, a copy of the catalogue does.`,
  [TrafficReasonEnum.Automated]: (v, peak) =>
    v.network?.kind === TrafficNetworkKindEnum.Hosting
      ? `Takes a lot of product data from a hosting company, where shoppers rarely come from: ${peak}.`
      : `A script takes a lot of product data: ${v.scriptPercent}% of its requests, ${peak}.`,
  [TrafficReasonEnum.Refused]: (v) => `Keeps calling after being refused: ${v.refused.toLocaleString()} of ${v.requests.toLocaleString()} requests.`,
  [TrafficReasonEnum.Heavy]: (v, peak) =>
    `Takes far more than a shopper, from ${v.browsers.length === 1 ? 'one browser' : `${v.browsers.length} browsers`}: ${peak}.`,
};

/** why it looks suspicious, one sentence each with its numbers */
export const reasonLines = (v: ITrafficVisitor): string[] => {
  const peak = peakDay(v.daily);
  const text = peak ? `${peak.limitPercent}% of a daily limit on ${dayLabel(peak.day)}` : '';
  return v.reasons.map((r) => REASON_TEXT[r](v, text));
};
