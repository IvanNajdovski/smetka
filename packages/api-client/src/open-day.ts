import type { IStoreOpenDay } from '@smetka/shared-types';

/** message keys of the apps' OpenDay texts */
export type TOpenDayKey =
  | 'openUntil'
  | 'closedAt'
  | 'openUsually'
  | 'openSunday'
  | 'openHoliday'
  | 'closedToday'
  | 'closedSunday'
  | 'closedHoliday'
  | 'check';

export interface IOpenDayNote {
  key: TOpenDayKey;
  /** HH:MM for openUntil and closedAt */
  time?: string;
  tone: 'plain' | 'warning';
}

const two = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD by the device's clock */
export const localDay = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

/** the line a store shows about today, by the device's clock; none when
 *  nothing is known, or when the answer is from another day */
export const openDayNote = (openDay: IStoreOpenDay | undefined, now: Date): IOpenDayNote | undefined => {
  if (!openDay || openDay.date !== localDay(now)) return undefined;
  const { state, closes, reason, isUsual } = openDay;
  if (state === 'check') return { key: 'check', tone: 'warning' };
  if (state === 'closed') {
    if (reason === 'holiday') return { key: 'closedHoliday', tone: 'warning' };
    return { key: isUsual ? 'closedSunday' : 'closedToday', tone: 'warning' };
  }
  if (reason === 'holiday') return { key: 'openHoliday', tone: 'warning' };
  if (isUsual) return { key: 'openSunday', tone: 'plain' };
  if (!closes) return { key: 'openUsually', tone: 'plain' };
  // 00:00 to 05:00 is after midnight: still open all evening
  const isPast = closes > '05:00' && closes <= `${two(now.getHours())}:${two(now.getMinutes())}`;
  return isPast ? { key: 'closedAt', time: closes, tone: 'warning' } : { key: 'openUntil', time: closes, tone: 'plain' };
};

/** message keys of the map's lines about now, beside OpenDay's */
export type TOpenNowKey = TOpenDayKey | 'opensToday' | 'opensTomorrow' | 'opensOn' | 'closedForNow';

export interface IOpenNow {
  /** surely (by its hours) or usually (by the Sunday and holiday rule) closed at this moment */
  isClosed: boolean;
  /** none: nothing is known, and nothing is said */
  key?: TOpenNowKey;
  /** HH:MM */
  time?: string;
  /** ISO weekday it opens on, for opensOn */
  weekday?: number;
}

/** the next day it surely opens after today; a day nothing is known about ends the search */
const nextOpening = (openDays: IStoreOpenDay[], now: Date): IOpenNow | undefined => {
  for (let ahead = 1; ahead <= 6; ahead++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
    const day = openDays.find((d) => d.date === localDay(date));
    if (day?.state === 'closed') continue;
    if (day?.state !== 'open' || !day.opens) return undefined;
    return ahead === 1
      ? { isClosed: true, key: 'opensTomorrow', time: day.opens }
      : { isClosed: true, key: 'opensOn', time: day.opens, weekday: date.getDay() || 7 };
  }
  return undefined;
};

/** whether a store on the map is open at this moment, by the device's clock */
export const storeOpenNow = (
  store: { openDays?: IStoreOpenDay[]; isTemporarilyClosed?: boolean },
  now: Date,
): IOpenNow => {
  if (store.isTemporarilyClosed) return { isClosed: true, key: 'closedForNow' };
  const openDays = store.openDays ?? [];
  const today = openDays.find((d) => d.date === localDay(now));
  const note = openDayNote(today, now);
  if (!today || !note) return { isClosed: false };
  if (today.state === 'open') {
    const isEarly = today.opens !== undefined && `${two(now.getHours())}:${two(now.getMinutes())}` < today.opens;
    if (isEarly) return { isClosed: true, key: 'opensToday', time: today.opens };
    if (note.key !== 'closedAt') return { isClosed: false, key: note.key, time: note.time };
  } else if (today.state === 'check') return { isClosed: false, key: 'check' };
  return nextOpening(openDays, now) ?? { isClosed: true, key: note.key, time: note.time };
};
