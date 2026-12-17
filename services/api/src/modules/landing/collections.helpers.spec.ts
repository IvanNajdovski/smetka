import { describe, expect, it } from 'vitest';

import { COLLECTION_BY_SLUG } from './collections.constants.js';
import { orthodoxEaster, seasonOf, seasonWindows } from './collections.helpers.js';

const iso = (d: Date) => d.toISOString().slice(0, 10);

describe('orthodoxEaster', () => {
  it.each([
    [2024, '2024-05-05'],
    [2025, '2025-04-20'],
    [2026, '2026-04-12'],
    [2027, '2027-05-02'],
    [2028, '2028-04-16'],
  ])('%i is %s', (year, day) => {
    expect(iso(orthodoxEaster(year))).toBe(day);
  });
});

describe('seasonWindows', () => {
  it('runs a fixed window past New Year into the next year', () => {
    expect(seasonWindows({ kind: 'fixed', from: [11, 28], to: [1, 6] }, 2026)).toEqual([
      { from: '2026-11-28', to: '2027-01-06', name: undefined },
    ]);
  });

  it('counts Great Lent back from Easter (Clean Monday to Holy Saturday)', () => {
    expect(seasonWindows({ kind: 'easter', from: -48, to: -1 }, 2026)).toEqual([
      { from: '2026-02-23', to: '2026-04-11', name: undefined },
    ]);
  });

  it("gives the Apostles' fast from the Monday after All Saints to 11 July", () => {
    expect(seasonWindows({ kind: 'apostles' }, 2026)).toEqual([{ from: '2026-06-08', to: '2026-07-11', name: undefined }]);
  });

  it("starts the Apostles' fast later in a year with a late Easter", () => {
    expect(seasonWindows({ kind: 'apostles' }, 2027)).toEqual([{ from: '2027-06-28', to: '2027-07-11', name: undefined }]);
  });
});

describe('seasonOf', () => {
  const posno = COLLECTION_BY_SLUG.get('posno')!.seasons;

  it('finds the Christmas fast in December, with its name', () => {
    const { active } = seasonOf(posno, '2026-12-17');
    expect(active).toMatchObject({ from: '2026-11-28', to: '2027-01-06' });
    expect(active?.name?.mk).toBe('Божиќен пост');
  });

  it('finds the Christmas fast that began the year before, in early January', () => {
    expect(seasonOf(posno, '2027-01-03').active).toMatchObject({ from: '2026-11-28', to: '2027-01-06' });
  });

  it('gives the next fast when none is on', () => {
    const { active, next } = seasonOf(posno, '2027-01-10');
    expect(active).toBeUndefined();
    expect(next).toMatchObject({ from: '2027-03-15', to: '2027-05-01' });
    expect(next?.name?.en).toBe('Great Lent');
  });

  it('keeps New Year packs on sale into mid January', () => {
    const ny = COLLECTION_BY_SLUG.get('new-year')!.seasons;
    expect(seasonOf(ny, '2027-01-14').active).toMatchObject({ from: '2026-12-01', to: '2027-01-14' });
    expect(seasonOf(ny, '2027-01-15').active).toBeUndefined();
  });

  it('takes dated windows in the year they start', () => {
    const rule = { kind: 'dates' as const, from: '2027-02-05', to: '2027-03-11' };
    expect(seasonWindows(rule, 2027)).toEqual([{ from: '2027-02-05', to: '2027-03-11', name: undefined }]);
    expect(seasonWindows(rule, 2026)).toEqual([]);
    expect(seasonOf([rule], '2027-03-01').active?.to).toBe('2027-03-11');
  });
});
