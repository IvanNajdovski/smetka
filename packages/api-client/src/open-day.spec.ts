import { describe, expect, it } from 'vitest';
import type { IStoreOpenDay } from '@smetka/shared-types';

import { openDayNote, storeOpenNow } from './open-day';

const day = (over: Partial<IStoreOpenDay>): IStoreOpenDay => ({ date: '2026-12-27', state: 'open', isUsual: false, ...over });
const at = (hours: number, minutes = 0) => new Date(2026, 11, 27, hours, minutes);

describe('openDayNote', () => {
  it.each([
    ['before closing', day({ closes: '20:00', reason: 'sunday' }), at(19, 59), { key: 'openUntil', time: '20:00' }],
    ['after closing', day({ closes: '20:00' }), at(20), { key: 'closedAt', time: '20:00' }],
    ['closing at midnight', day({ closes: '00:00' }), at(23), { key: 'openUntil', time: '00:00' }],
    ['a mall store on a Sunday', day({ reason: 'sunday', isUsual: true }), at(12), { key: 'openSunday' }],
    ['a mall store on a holiday', day({ closes: '20:00', reason: 'holiday', isUsual: true }), at(12), { key: 'openHoliday' }],
    ['closed by its own hours', day({ state: 'closed', reason: 'sunday' }), at(12), { key: 'closedToday' }],
    ['closed by the usual rule', day({ state: 'closed', reason: 'sunday', isUsual: true }), at(12), { key: 'closedSunday' }],
    ['closed on a holiday', day({ state: 'closed', reason: 'holiday', isUsual: true }), at(12), { key: 'closedHoliday' }],
    ['an ordinary day without hours', day({}), at(12), { key: 'openUsually' }],
    ['hours unknown', day({ state: 'check', reason: 'sunday', isUsual: true }), at(12), { key: 'check' }],
  ])('%s', (_name, openDay, now, expected) => {
    expect(openDayNote(openDay, now)).toMatchObject(expected);
  });

  it('says nothing about an answer from another day, or without one', () => {
    expect(openDayNote(day({ date: '2026-12-26', closes: '20:00' }), at(12))).toBeUndefined();
    expect(openDayNote(undefined, at(12))).toBeUndefined();
  });
});

describe('storeOpenNow', () => {
  // 27 December 2026 is a Sunday
  const monday = day({ date: '2026-12-28', opens: '08:00', closes: '21:00' });
  const openToday = day({ opens: '08:00', closes: '21:00' });
  const closedToday = day({ state: 'closed', reason: 'sunday' });
  it.each([
    ['open', { openDays: [openToday, monday] }, at(12), { isClosed: false, key: 'openUntil', time: '21:00' }],
    ['before it opens', { openDays: [openToday, monday] }, at(7, 59), { isClosed: true, key: 'opensToday', time: '08:00' }],
    ['after it closed', { openDays: [openToday, monday] }, at(21), { isClosed: true, key: 'opensTomorrow', time: '08:00' }],
    ['after it closed, tomorrow unknown', { openDays: [openToday] }, at(22), { isClosed: true, key: 'closedAt', time: '21:00' }],
    ['closed on Sunday', { openDays: [closedToday, monday] }, at(12), { isClosed: true, key: 'opensTomorrow', time: '08:00' }],
    [
      'closed two days in a row',
      { openDays: [closedToday, day({ date: '2026-12-28', state: 'closed' }), day({ date: '2026-12-29', opens: '07:30' })] },
      at(12),
      { isClosed: true, key: 'opensOn', time: '07:30', weekday: 2 },
    ],
    ['closed by the usual rule', { openDays: [day({ state: 'closed', reason: 'sunday', isUsual: true })] }, at(12), { isClosed: true, key: 'closedSunday' }],
    ['usually open', { openDays: [day({})] }, at(12), { isClosed: false, key: 'openUsually' }],
    ['may be open', { openDays: [day({ state: 'check', reason: 'sunday', isUsual: true })] }, at(12), { isClosed: false, key: 'check' }],
    ['closed for a while, whatever its hours', { openDays: [openToday], isTemporarilyClosed: true }, at(12), { isClosed: true, key: 'closedForNow' }],
    ['an old answer', { openDays: [day({ date: '2026-12-20', state: 'closed' })] }, at(12), { isClosed: false }],
    ['nothing known', {}, at(3), { isClosed: false }],
  ] as const)('%s', (_name, store, now, expected) => {
    expect(storeOpenNow({ ...store, openDays: 'openDays' in store ? [...store.openDays] : undefined }, now)).toEqual(expected);
  });
});
