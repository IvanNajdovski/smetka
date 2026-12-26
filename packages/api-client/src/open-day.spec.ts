import { describe, expect, it } from 'vitest';
import type { IStoreOpenDay } from '@smetka/shared-types';

import { openDayNote } from './open-day';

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
    ['hours unknown', day({ state: 'check', reason: 'sunday', isUsual: true }), at(12), { key: 'check' }],
  ])('%s', (_name, openDay, now, expected) => {
    expect(openDayNote(openDay, now)).toMatchObject(expected);
  });

  it('says nothing about an answer from another day, or without one', () => {
    expect(openDayNote(day({ date: '2026-12-26', closes: '20:00' }), at(12))).toBeUndefined();
    expect(openDayNote(undefined, at(12))).toBeUndefined();
  });
});
