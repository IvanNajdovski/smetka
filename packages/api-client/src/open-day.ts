import type { IStoreOpenDay } from '@smetka/shared-types';

/** message keys of the apps' OpenDay texts */
export type TOpenDayKey =
  | 'openUntil'
  | 'closedAt'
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

/** the line a store shows about today, by the device's clock; none on an
 *  ordinary day without hours, or when the answer is from another day */
export const openDayNote = (openDay: IStoreOpenDay | undefined, now: Date): IOpenDayNote | undefined => {
  if (!openDay || openDay.date !== `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`) return undefined;
  const { state, closes, reason, isUsual } = openDay;
  if (state === 'check') return { key: 'check', tone: 'warning' };
  if (state === 'closed') {
    if (reason === 'holiday') return { key: 'closedHoliday', tone: 'warning' };
    return { key: isUsual ? 'closedSunday' : 'closedToday', tone: 'warning' };
  }
  if (reason === 'holiday') return { key: 'openHoliday', tone: 'warning' };
  if (isUsual) return { key: 'openSunday', tone: 'plain' };
  if (!closes) return undefined;
  // 00:00 to 05:00 is after midnight: still open all evening
  const isPast = closes > '05:00' && closes <= `${two(now.getHours())}:${two(now.getMinutes())}`;
  return isPast ? { key: 'closedAt', time: closes, tone: 'warning' } : { key: 'openUntil', time: closes, tone: 'plain' };
};
