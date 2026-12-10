import type { IChainStoreAdmin, IStoreHoursDay } from '@smetka/shared-types';

import { DAY_SHORT, STORE_TIME_ZONE } from './chain-store-card.constants';
import type { IEffectiveWeek, TEffectiveSource, TOpenState } from './chain-store-card.types';

/** each day from yours, else the chain's, else Google's: a chain that names
 *  no Sunday gets Google's Sunday */
export const effectiveWeek = (s: IChainStoreAdmin): IEffectiveWeek => {
  const days: IStoreHoursDay[] = [];
  const sources = new Set<TEffectiveSource>();
  for (let w = 1; w <= 7; w++) {
    for (const [source, list] of [['manual', s.manual], ['site', s.site], ['google', s.google]] as const) {
      const day = list.find((d) => d.weekday === w);
      if (day) {
        days.push(day);
        sources.add(source);
        break;
      }
    }
  }
  return { sources: (['manual', 'site', 'google'] as const).filter((x) => sources.has(x)), days };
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

/** a pin from what a person pastes: Google Maps' copied coordinates
 *  ("41.977132, 21.443735"), a place link's `!3d…!4d…` (the shop itself),
 *  or an `@lat,lng` / `q=lat,lng` link (the map's centre). A short
 *  maps.app.goo.gl link holds no coordinates until opened. */
export const parsePin = (text: string): { lat: number; lng: number } | { error: 'short' | 'none' | 'outside' } => {
  const t = decodeURIComponent(text.trim());
  if (/^https?:\/\/(maps\.app\.goo\.gl|goo\.gl)\//i.test(t)) return { error: 'short' };
  const found =
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(t) ??
    /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/.exec(t) ??
    /[?&](?:q|query|ll|center)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/.exec(t) ??
    /^\(?\s*(-?\d+\.\d+)\s*[,;\s]\s*(-?\d+\.\d+)\s*\)?$/.exec(t);
  if (!found) return { error: 'none' };
  const lat = Number(found[1]);
  const lng = Number(found[2]);
  // North Macedonia with a margin, as the API checks
  if (lat < 40.5 || lat > 42.6 || lng < 20.2 || lng > 23.3) return { error: 'outside' };
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
};

/** metres between two pins */
export const metresBetween = (a: { lat: number; lng: number }, b: { lat: number; lng: number }): number => {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * 6371000 * Math.asin(Math.sqrt(h)));
};
