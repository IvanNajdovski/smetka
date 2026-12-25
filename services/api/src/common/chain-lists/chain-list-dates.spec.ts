import { describe, expect, it } from 'vitest';

import { ChainListIssueEnum } from '@smetka/shared-types';

import { chainListDate, listWarning, oldListDate } from './chain-list-dates.js';
import type { IChainListRow } from './chain-list-dates.js';

const TODAY = '2026-12-25';
const row = (r: Partial<IChainListRow>): IChainListRow => ({ slug: 'x', read_day: TODAY, stamp: null, stamp_seen: null, ...r });

// both real, as of 2026-12-25
const kam = row({ slug: 'kam', read_day: '2026-12-24', stamp: '2026-12-09', stamp_seen: TODAY });
const amaro = row({ slug: 'amaro', read_day: '2026-12-21' });

describe('chain list dates', () => {
  it('KAM: a new file every day with the list of 9 December inside', () => {
    expect(oldListDate(kam, TODAY)).toBe('2026-12-09');
    expect(listWarning(kam, TODAY)).toEqual({ issue: ChainListIssueEnum.SameList, listDate: '2026-12-09', days: 16 });
  });

  it('Amaro: no stamp, the site stopped answering', () => {
    expect(oldListDate(amaro, TODAY)).toBe('2026-12-21');
    expect(listWarning(amaro, TODAY)).toEqual({ issue: ChainListIssueEnum.NoList, listDate: '2026-12-21', days: 4 });
  });

  it('says nothing about a chain that is in today, with or without a stamp', () => {
    for (const r of [row({}), row({ stamp: TODAY, stamp_seen: TODAY })]) {
      expect(oldListDate(r, TODAY)).toBeUndefined();
      expect(listWarning(r, TODAY)).toBeNull();
    }
  });

  it('warns the admin on the third day, shows the date on the site from the fourth', () => {
    const third = row({ read_day: '2026-12-22' });
    expect(oldListDate(third, TODAY)).toBeUndefined();
    expect(listWarning(third, TODAY)?.days).toBe(3);
    expect(oldListDate(row({ read_day: '2026-12-21' }), TODAY)).toBe('2026-12-21');
  });

  it("today's stamp doesn't make up for imports that keep failing", () => {
    expect(chainListDate(row({ read_day: '2026-12-18', stamp: TODAY, stamp_seen: TODAY }))?.date).toBe('2026-12-18');
  });

  it('ignores a stamp last seen long before the import (the probe kept failing)', () => {
    expect(chainListDate(row({ stamp: '2026-12-10', stamp_seen: '2026-12-10' }))?.date).toBe(TODAY);
  });

  it('a chain never imported has no date', () => {
    expect(oldListDate(row({ read_day: null }), TODAY)).toBeUndefined();
    expect(listWarning(row({ read_day: null }), TODAY)).toBeNull();
  });
});
