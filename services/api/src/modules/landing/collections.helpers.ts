import type { ICollectionText } from '@smetka/shared-types';

import type { TSeasonRule } from './collections.constants.js';

export interface ISeasonWindow {
  /** ISO dates, both included */
  from: string;
  to: string;
  name?: ICollectionText;
}

const iso = (d: Date): string => d.toISOString().slice(0, 10);
const utc = (year: number, month: number, day: number): Date => new Date(Date.UTC(year, month - 1, day));
const addDays = (d: Date, days: number): Date => new Date(d.getTime() + days * 86_400_000);

/** Orthodox Easter Sunday as a civil (Gregorian) date: Meeus' Julian
 *  algorithm, plus the calendars' 13-day gap (right for 1900-2099) */
export const orthodoxEaster = (year: number): Date => {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  return addDays(utc(year, month, day), 13);
};

/** the windows a rule makes that start in `year` (a fixed window running
 *  past New Year ends the next year) */
export const seasonWindows = (rule: TSeasonRule, year: number): ISeasonWindow[] => {
  if (rule.kind === 'fixed') {
    const from = utc(year, rule.from[0], rule.from[1]);
    const wraps = rule.to[0] < rule.from[0] || (rule.to[0] === rule.from[0] && rule.to[1] < rule.from[1]);
    const to = utc(wraps ? year + 1 : year, rule.to[0], rule.to[1]);
    return [{ from: iso(from), to: iso(to), name: rule.name }];
  }
  if (rule.kind === 'dates') {
    return rule.from.startsWith(String(year)) ? [{ from: rule.from, to: rule.to, name: rule.name }] : [];
  }
  const easter = orthodoxEaster(year);
  if (rule.kind === 'easter') {
    return [{ from: iso(addDays(easter, rule.from)), to: iso(addDays(easter, rule.to)), name: rule.name }];
  }
  const from = addDays(easter, 57);
  const to = utc(year, 7, 11);
  return from <= to ? [{ from: iso(from), to: iso(to), name: rule.name }] : [];
};

/** the window `day` (ISO) falls in, else the next one to start */
export const seasonOf = (rules: TSeasonRule[], day: string): { active?: ISeasonWindow; next?: ISeasonWindow } => {
  const year = Number(day.slice(0, 4));
  const windows = [year - 1, year, year + 1]
    .flatMap((y) => rules.flatMap((r) => seasonWindows(r, y)))
    .sort((a, b) => a.from.localeCompare(b.from));
  const active = windows.find((w) => w.from <= day && day <= w.to);
  const next = windows.find((w) => w.from > day);
  return { active, next };
};

/** today in Skopje, as an ISO date */
export const skopjeToday = (now = new Date()): string =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Skopje' }).format(now);
