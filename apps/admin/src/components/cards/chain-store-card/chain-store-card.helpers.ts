import type { IChainStoreAdmin, IStoreHoursDay } from '@smetka/shared-types';

import { DAY_SHORT, STORE_TIME_ZONE } from './chain-store-card.constants';
import type { IEffectiveWeek, TOpenState } from './chain-store-card.types';

export const effectiveWeek = (s: IChainStoreAdmin): IEffectiveWeek => {
  if (s.manual.length) return { source: 'manual', days: s.manual };
  if (s.site.length) return { source: 'site', days: s.site };
  if (s.google.length) return { source: 'google', days: s.google };
  return { days: [] };
};

const dayText = (d?: IStoreHoursDay): string =>
  !d ? '?' : !d.periods.length ? 'closed' : d.periods.map((p) => `${p.opens}–${p.closes}`).join(', ');

/** "Mon–Sat 08:00–21:30 · Sun closed": runs of days with the same hours */
export const weekSummary = (days: IStoreHoursDay[]): string => {
  if (!days.length) return '';
  const parts: string[] = [];
  let start = 1;
  for (let w = 2; w <= 8; w++) {
    const prev = dayText(days.find((d) => d.weekday === w - 1));
    if (w <= 7 && dayText(days.find((d) => d.weekday === w)) === prev) continue;
    if (prev !== '?') parts.push(`${DAY_SHORT[start]}${w - 1 > start ? `–${DAY_SHORT[w - 1]}` : ''} ${prev}`);
    start = w;
  }
  return parts.join(' · ');
};

/** the weekday (ISO) and HH:MM in Skopje at `now` */
export const skopjeNow = (now: Date): { weekday: number; time: string } => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: STORE_TIME_ZONE,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return { weekday: DAY_SHORT.indexOf(get('weekday')), time: `${get('hour')}:${get('minute')}` };
};

/** open or closed right now, with the time it changes ("until 21:30") */
export const openState = (s: IChainStoreAdmin, now: Date): { state: TOpenState; note?: string } => {
  if (s.businessStatus === 'CLOSED_PERMANENTLY') return { state: 'closedPermanently' };
  if (s.businessStatus === 'CLOSED_TEMPORARILY') return { state: 'closedTemporarily' };
  const { days } = effectiveWeek(s);
  const { weekday, time } = skopjeNow(now);
  const today = days.find((d) => d.weekday === weekday);
  if (!today) return { state: 'unknown' };
  const open = today.periods.find((p) => p.opens <= time && time < p.closes);
  if (open) return { state: 'open', note: `until ${open.closes}` };
  const later = today.periods.find((p) => p.opens > time);
  return { state: 'closed', note: later ? `opens ${later.opens}` : undefined };
};
