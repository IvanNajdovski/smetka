import { describe, expect, it } from 'vitest';

import { isPublicHoliday, skopjeDay, skopjeTime, storeOpenDay, storeOpenDays, withoutShutBranches, type IStoreDayHours } from './shop-hours.helpers.js';

// the ministry's 2027 list, as published in November 2026
const HOLIDAYS_2027 = [
  '2027-01-01', '2027-01-07', '2027-03-09', '2027-05-01', '2027-05-03', '2027-05-24',
  '2027-08-02', '2027-09-08', '2027-10-11', '2027-10-23', '2027-12-08',
];

const days = (year: number) => {
  const out: string[] = [];
  for (let ms = Date.UTC(year, 0, 1); ms < Date.UTC(year + 1, 0, 1); ms += 86_400_000) out.push(new Date(ms).toISOString().slice(0, 10));
  return out;
};

describe('isPublicHoliday', () => {
  it('gives exactly the published 2027 list', () => {
    expect(days(2027).filter(isPublicHoliday)).toEqual(HOLIDAYS_2027);
  });

  it('frees the Monday after a holiday on a Sunday (2026)', () => {
    expect(['2026-05-25', '2026-08-03', '2026-10-12', '2026-04-13', '2026-03-20'].every(isPublicHoliday)).toBe(true);
  });

  it('is an ordinary day when only one community has it off', () => {
    expect(['2027-01-06', '2027-01-19', '2027-04-30', '2027-11-22'].some(isPublicHoliday)).toBe(false);
  });
});

describe('skopjeDay', () => {
  it('is already Sunday in Skopje late on Saturday UTC', () => {
    expect(skopjeDay(new Date('2026-12-26T23:30:00Z'))).toEqual({ date: '2026-12-27', weekday: 7, isHoliday: false });
  });
});

const row = (weekday: number, opens: string | null, closes: string | null, source = 'site'): IStoreDayHours => ({ source, weekday, opens, closes });
const shop = (over: Partial<Parameters<typeof storeOpenDay>[0]> = {}) => ({ inMall: false, town: 'Скопје', hours: [], ...over });
const SUNDAY = { date: '2026-12-27', weekday: 7, isHoliday: false };
const MONDAY = { date: '2026-12-28', weekday: 1, isHoliday: false };
const NEW_YEAR = { date: '2027-01-01', weekday: 5, isHoliday: true };

describe('storeOpenDay on a Sunday', () => {
  it.each([
    ['no hours: closed by the usual rule', shop(), { state: 'closed', isUsual: true }],
    ['no hours, in a mall: open', shop({ inMall: true }), { state: 'open', isUsual: true }],
    ['no hours in Ohrid: check', shop({ town: 'Охрид' }), { state: 'check', isUsual: true }],
    ['its own hours win over the rule', shop({ hours: [row(7, '09:00:00', '17:00:00')] }), { state: 'open', closes: '17:00', isUsual: false }],
    ['a mall store that says closed', shop({ inMall: true, hours: [row(7, null, null)] }), { state: 'closed', isUsual: false }],
    ["a person's hours win over the chain's", shop({ hours: [row(7, '09:00:00', '17:00:00'), row(7, null, null, 'manual')] }), { state: 'closed', isUsual: false }],
  ])('%s', (_name, store, expected) => {
    expect(storeOpenDay(store, SUNDAY)).toMatchObject({ date: '2026-12-27', reason: 'sunday', ...expected });
  });
});

describe('storeOpenDay on other days', () => {
  it('is open without times on an ordinary day without hours', () => {
    expect(storeOpenDay(shop(), MONDAY)).toEqual({ date: '2026-12-28', state: 'open', isUsual: false });
  });

  it('closes at the end of the last period', () => {
    const hours = [row(1, '17:00:00', '20:00:00'), row(1, '08:00:00', '12:00:00')];
    expect(storeOpenDay(shop({ hours }), MONDAY)).toEqual({ date: '2026-12-28', state: 'open', opens: '08:00', closes: '20:00', isUsual: false });
  });

  it.each([
    ['a store with Friday hours is still closed', shop({ hours: [row(5, '07:00:00', '20:00:00')] }), 'closed'],
    ['a mall store opens', shop({ inMall: true }), 'open'],
    ['a store open on Sundays may open', shop({ hours: [row(7, '09:00:00', '17:00:00')] }), 'check'],
    ['a store in Struga may open', shop({ town: 'Струга' }), 'check'],
  ])('public holiday: %s', (_name, store, state) => {
    expect(storeOpenDay(store, NEW_YEAR)).toMatchObject({ state, reason: 'holiday', isUsual: true });
  });
});

describe('storeOpenDays', () => {
  const week = [1, 2, 3, 4, 5, 6].map((d) => row(d, '08:00:00', '21:00:00'));
  const SATURDAY = { date: '2026-12-26', weekday: 6, isHoliday: false };

  it('goes past a closed Sunday to the Monday it opens', () => {
    const days = storeOpenDays(shop({ hours: [...week, row(7, null, null)] }), SATURDAY);
    expect(days.map((d) => [d.date, d.state, d.opens])).toEqual([
      ['2026-12-26', 'open', '08:00'],
      ['2026-12-27', 'closed', undefined],
      ['2026-12-28', 'open', '08:00'],
    ]);
  });

  it('is today and tomorrow when it opens tomorrow', () => {
    expect(storeOpenDays(shop({ hours: week }), MONDAY).map((d) => d.date)).toEqual(['2026-12-28', '2026-12-29']);
  });

  it('without hours: only the days the usual rule knows', () => {
    expect(storeOpenDays(shop(), SATURDAY).map((d) => [d.date, d.state])).toEqual([
      ['2026-12-26', 'open'],
      ['2026-12-27', 'closed'],
      ['2026-12-28', 'open'],
    ]);
    // open without times; isUsual would read "usually open on Sundays" in older apps
    expect(storeOpenDays(shop(), MONDAY)[0]).toEqual({ date: '2026-12-28', state: 'open', isUsual: false });
  });
});

describe('withoutShutBranches', () => {
  const until = (closes?: string) => ({ date: '2026-12-28', state: 'open' as const, closes, isUsual: false });
  const near = { id: 'near', chainId: 'kam' };
  const far = { id: 'far', chainId: 'kam' };
  const other = { id: 'other', chainId: 'vero' };
  const openDays = new Map([['near', until('21:00')], ['far', until('22:00')], ['other', undefined]]);
  const ids = (time: string, found: (id: string) => number = () => 5) =>
    withoutShutBranches([near, far, other], openDays, found, time).map((s) => s.id);

  it('keeps every store until one closes, then its chain’s open one', () => {
    expect(ids('20:59')).toEqual(['near', 'far', 'other']);
    expect(ids('21:00')).toEqual(['far', 'other']);
  });

  it('keeps them all once the whole chain is shut', () => {
    expect(ids('22:00')).toEqual(['near', 'far', 'other']);
  });

  it('keeps a shut store when the open one lists fewer products', () => {
    expect(ids('21:30', (id) => (id === 'far' ? 2 : 5))).toEqual(['near', 'far', 'other']);
  });

  it('reads the clock in Skopje', () => {
    expect(skopjeTime(new Date('2026-12-26T20:05:00Z'))).toBe('21:05');
  });
});
