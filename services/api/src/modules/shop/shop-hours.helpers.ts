import type { IStoreOpenDay } from '@smetka/shared-types';

/**
 * Whether a store opens on a day. Its own hours decide (a person's, else the
 * chain's, else Google's, day by day); where they don't say, the owner's rule
 * does: stores in malls open on Sundays and public holidays, the others work
 * Monday to Saturday (sent as open without times) and close on public
 * holidays. Days that are a holiday for one community only are ordinary days.
 */

export interface IStoreDayHours {
  source: string;
  weekday: number;
  /** null = closed that day */
  opens: string | null;
  closes: string | null;
}

export interface IStoreDay {
  date: string;
  /** ISO: 1 Monday - 7 Sunday */
  weekday: number;
  isHoliday: boolean;
}

const SOURCES = ['manual', 'site', 'google'];
const SUNDAY = 7;

// stores here open on Sundays outside malls too (KAM's and Ramstore's own
// hours): without hours of its own such a store is "check", never closed
const OPEN_SUNDAY_TOWNS = new Set(['Охрид', 'Струга']);

// the same date every year; one on a Sunday also frees the Monday after
const FIXED_HOLIDAYS = ['01-01', '01-07', '05-01', '05-24', '08-02', '09-08', '10-11', '10-23', '12-08'];
// the first day of Рамазан Бајрам, from the ministry's yearly programme: add
// each new year (data/brand-catalogs/README.md, "Store hours")
const BAJRAM: Record<number, string> = { 2026: '2026-03-20', 2027: '2027-03-09' };

const DAY_MS = 24 * 60 * 60 * 1000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || SUNDAY;

/** Orthodox Easter Monday (Meeus' Julian rule, 13 days to the civil calendar until 2099). */
const easterMonday = (year: number): string => {
  const d = (19 * (year % 19) + 15) % 30;
  const e = (2 * (year % 4) + 4 * (year % 7) - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  return isoDay(Date.UTC(year, month - 1, day) + 14 * DAY_MS);
};

/** A day off for all citizens. */
export function isPublicHoliday(date: string): boolean {
  const year = Number(date.slice(0, 4));
  if (date === easterMonday(year) || date === BAJRAM[year]) return true;
  if (FIXED_HOLIDAYS.includes(date.slice(5))) return true;
  const dayBefore = isoDay(Date.parse(`${date}T00:00:00Z`) - DAY_MS);
  return weekdayOf(dayBefore) === SUNDAY && FIXED_HOLIDAYS.includes(dayBefore.slice(5));
}

const storeDay = (date: string): IStoreDay => ({ date, weekday: weekdayOf(date), isHoliday: isPublicHoliday(date) });

/** The day in Skopje at `now`. */
export function skopjeDay(now: Date): IStoreDay {
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Skopje',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return storeDay(date);
}

/** HH:MM in Skopje at `now`. */
export const skopjeTime = (now: Date): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Skopje', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);

/** Already closed for the day (shut), surely still to be open, or unknown. */
const lateState = (day: IStoreOpenDay | undefined, time: string): 'open' | 'shut' | undefined => {
  if (day?.state !== 'open' || !day.closes || day.reason === 'holiday') return undefined;
  // 00:00 to 05:00 is after midnight: still open all evening
  return day.closes > '05:00' && day.closes <= time ? 'shut' : 'open';
};

/** Late in the day, a chain's shut stores give way to its stores still open
 *  that list as many of the products; with none, they stay. */
export function withoutShutBranches<T extends { id: string; chainId: string }>(
  stores: T[],
  openDays: ReadonlyMap<string, IStoreOpenDay | undefined>,
  found: (id: string) => number,
  time: string,
): T[] {
  const mostOpen = new Map<string, number>();
  for (const s of stores) {
    if (lateState(openDays.get(s.id), time) === 'open') mostOpen.set(s.chainId, Math.max(mostOpen.get(s.chainId) ?? 0, found(s.id)));
  }
  return stores.filter((s) => lateState(openDays.get(s.id), time) !== 'shut' || (mostOpen.get(s.chainId) ?? 0) < Math.max(1, found(s.id)));
}

/** One weekday's hours from the first source that names it: undefined = unknown, no periods = closed. */
const hoursOn = (hours: IStoreDayHours[], weekday: number): { opens: string; closes: string }[] | undefined => {
  for (const source of SOURCES) {
    const rows = hours.filter((h) => h.source === source && h.weekday === weekday);
    if (rows.length > 0) {
      return rows.flatMap((h) => (h.opens && h.closes ? [{ opens: h.opens.slice(0, 5), closes: h.closes.slice(0, 5) }] : []));
    }
  }
  return undefined;
};

const firstOpen = (periods: { opens: string; closes: string }[]): string => periods.map((p) => p.opens).sort()[0];

const lastClose = (periods: { opens: string; closes: string }[] | undefined): string | undefined =>
  periods?.length ? periods.reduce((a, b) => (b.opens > a.opens ? b : a)).closes : undefined;

export function storeOpenDay(
  store: { inMall: boolean; town: string | null; hours: IStoreDayHours[] },
  day: IStoreDay,
): IStoreOpenDay | undefined {
  const known = hoursOn(store.hours, day.weekday);
  const sunday = hoursOn(store.hours, SUNDAY);
  const { date } = day;

  if (day.isHoliday) {
    // no source has holiday hours; a store shut on Sundays has no exemption
    if (store.inMall && sunday?.length !== 0) {
      return { date, state: 'open', closes: lastClose(known), reason: 'holiday', isUsual: true };
    }
    const mayOpen = sunday ? sunday.length > 0 : OPEN_SUNDAY_TOWNS.has(store.town ?? '');
    return { date, state: mayOpen ? 'check' : 'closed', reason: 'holiday', isUsual: true };
  }

  const reason = day.weekday === SUNDAY ? ('sunday' as const) : undefined;
  if (known) {
    return known.length > 0
      ? { date, state: 'open', opens: firstOpen(known), closes: lastClose(known), reason, isUsual: false }
      : { date, state: 'closed', reason, isUsual: false };
  }
  // open without times: "usually open today". isUsual stays false, since app
  // versions before 2026-12-28 read it as "usually open on Sundays"
  if (!reason) return { date, state: 'open', isUsual: false };
  if (store.inMall) return { date, state: 'open', reason, isUsual: true };
  return { date, state: OPEN_SUNDAY_TOWNS.has(store.town ?? '') ? 'check' : 'closed', reason, isUsual: true };
}

/** how far ahead a store's next opening is looked for: past a long weekend */
const DAYS_AHEAD = 5;

/** Today and the days after it until the store surely opens again (tomorrow
 *  always: a phone keeps the answer past midnight). Days nothing is known
 *  about are left out. */
export function storeOpenDays(store: Parameters<typeof storeOpenDay>[0], today: IStoreDay): IStoreOpenDay[] {
  const out: IStoreOpenDay[] = [];
  for (let ahead = 0; ahead <= DAYS_AHEAD; ahead++) {
    const day = storeOpenDay(store, storeDay(isoDay(Date.parse(`${today.date}T00:00:00Z`) + ahead * DAY_MS)));
    if (day) out.push(day);
    if (ahead > 0 && day?.state !== 'closed') break;
  }
  return out;
}
