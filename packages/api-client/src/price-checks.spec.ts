import { PriceRecordEnum, PriceVerdictEnum, type IProductPriceCheck } from '@smetka/shared-types';
import { describe, expect, it, vi } from 'vitest';

import { cardVerdict, isCheckOf, priceCheckLoader, priceRecordKey } from './price-checks';

const check = (verdict: PriceVerdictEnum, price = 70): IProductPriceCheck => ({
  day: '2026-12-22', days: 30, price, low: 70, high: 90, usual: 80, verdict,
});

describe('priceCheckLoader', () => {
  it('asks once for the cards that appear together, and says null for one without an answer', async () => {
    const fetchChecks = vi.fn(async () => ({ checks: { a: check(PriceVerdictEnum.Lowest) } }));
    const load = priceCheckLoader(fetchChecks);
    const [a, again, b] = await Promise.all([load('a'), load('a'), load('b')]);
    expect(fetchChecks.mock.calls).toEqual([[['a', 'b']]]);
    expect(a?.verdict).toBe(PriceVerdictEnum.Lowest);
    expect(again).toBe(a);
    expect(b).toBeNull();
  });

  it('splits what the API would refuse, and a failed part fails alone', async () => {
    const fetchChecks = vi.fn(async (ids: string[]) => {
      if (ids.includes('0')) throw new Error('offline');
      return { checks: {} };
    });
    const load = priceCheckLoader(fetchChecks);
    const answers = await Promise.allSettled(Array.from({ length: 61 }, (_, i) => load(String(i))));
    expect(fetchChecks.mock.calls.map(([ids]) => ids.length)).toEqual([60, 1]);
    expect(answers[0].status).toBe('rejected');
    expect(answers[60]).toEqual({ status: 'fulfilled', value: null });
  });
});

describe('cardVerdict', () => {
  it.each([
    ['the lowest price', check(PriceVerdictEnum.Lowest), 70, PriceVerdictEnum.Lowest],
    ['a high one', check(PriceVerdictEnum.High, 90), 90, PriceVerdictEnum.High],
    ['nothing for a usual price', check(PriceVerdictEnum.Usual), 70, undefined],
    ['nothing for a dearer chain than the lowest', check(PriceVerdictEnum.Lowest), 79, undefined],
    ['nothing without an answer', null, 70, undefined],
  ])('says %s', (_name, given, price, expected) => {
    expect(cardVerdict(given, price)).toBe(expected);
  });
});

describe('priceRecordKey', () => {
  it.each([
    [{ kind: PriceRecordEnum.Lowest, months: 1 }, 'lowestDays'],
    [{ kind: PriceRecordEnum.Lowest, months: 3 }, 'lowestMonths'],
    [{ kind: PriceRecordEnum.Highest, months: 12 }, 'highestMonths'],
    [{ kind: PriceRecordEnum.Highest, since: '2026-08-28' }, 'highestSince'],
  ])('%o is %s', (record, key) => {
    expect(priceRecordKey({ ...record, usual: 80 })).toBe(key);
  });
});

describe('isCheckOf', () => {
  it.each([
    ['its price', check(PriceVerdictEnum.Usual), 70, true],
    ['a price changed since', check(PriceVerdictEnum.Lowest), 75, false],
    ['no confirmed price', check(PriceVerdictEnum.Lowest), undefined, false],
    ['no answer', null, 70, false],
  ])('for %s', (_name, given, price, expected) => {
    expect(isCheckOf(given, price)).toBe(expected);
  });
});
