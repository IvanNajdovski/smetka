import type { ILandingOffer, TLandingDeal } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';

import { compareMonths, monthsOfReceipts, personalInflation, pickMyDeals, previousMonthKey } from './home.helpers';

const NOW = new Date(2026, 11, 3); // 3 Dec 2026

const chain = (name: string) => ({ id: name, slug: name.toLowerCase(), name });
const offer = (name: string, price: number, extra: Partial<ILandingOffer> = {}): ILandingOffer => ({
  chain: chain(name),
  price,
  ...extra,
});
const product = (id: string, offers: ILandingOffer[]) =>
  ({ goldProductId: id, name: id, chain: offers[0].chain, price: offers[0].price, offers }) as unknown as TLandingDeal;

describe('previousMonthKey', () => {
  it('crosses the year', () => {
    expect(previousMonthKey('2026-01')).toBe('2025-12');
    expect(previousMonthKey('2026-12')).toBe('2026-11');
  });
});

describe('compareMonths', () => {
  it('compares this month with the last', () => {
    const result = compareMonths(
      [
        { month: '2026-12', total: 1100, receiptCount: 2 },
        { month: '2026-11', total: 1000, receiptCount: 5 },
      ],
      NOW,
    );
    expect(result).toEqual({ month: '2026-12', total: 1100, receiptCount: 2, previousTotal: 1000, changePct: 10 });
  });

  it('is 0 this month without a receipt, and no change without last month', () => {
    expect(compareMonths([{ month: '2026-10', total: 500, receiptCount: 1 }], NOW)).toEqual({
      month: '2026-12',
      total: 0,
      receiptCount: 0,
      previousTotal: undefined,
      changePct: undefined,
    });
  });
});

describe('pickMyDeals', () => {
  const mine = new Set(['Kipper', 'Vero']);

  it("keeps promotions at the user's chains, at that chain's price, deepest first", () => {
    const deals = pickMyDeals(
      [
        product('a', [offer('Ramstore', 50, { discountPct: 30, regularPrice: 70 }), offer('Kipper', 60, { discountPct: 10, regularPrice: 67 })]),
        product('b', [offer('Vero', 40, { discountPct: 20, regularPrice: 50 })]),
        product('c', [offer('Kipper', 40)]),
      ],
      mine,
      10,
    );
    expect(deals.map((d) => [d.goldProductId, d.chain.name, d.price, d.discountPct])).toEqual([
      ['b', 'Vero', 40, 20],
      ['a', 'Kipper', 60, 10],
    ]);
  });

  it('skips unconfirmed, second-class, short-dated and reduced offers, and caps the count', () => {
    const deals = pickMyDeals(
      [
        product('a', [offer('Kipper', 10, { discountPct: 50, unconfirmed: { stores: 1, stores30d: 9 } })]),
        product('b', [offer('Kipper', 10, { discountPct: 50, secondClass: true })]),
        product('e', [offer('Kipper', 10, { discountPct: 50, shortDated: {} })]),
        product('f', [offer('Kipper', 10, { discountPct: 50, reduced: true })]),
        product('c', [offer('Kipper', 10, { discountPct: 5 })]),
        product('d', [offer('Vero', 10, { discountPct: 6 })]),
      ],
      mine,
      1,
    );
    expect(deals.map((d) => d.goldProductId)).toEqual(['d']);
  });
});

describe('monthsOfReceipts', () => {
  it('counts calendar months from the oldest, this one included', () => {
    expect(monthsOfReceipts([], NOW)).toBe(0);
    expect(monthsOfReceipts([{ month: '2026-12', total: 1, receiptCount: 1 }], NOW)).toBe(1);
    expect(monthsOfReceipts([{ month: '2026-10', total: 1, receiptCount: 1 }], NOW)).toBe(3);
    expect(monthsOfReceipts([{ month: '2025-12', total: 1, receiptCount: 1 }], NOW)).toBe(13);
  });
});

describe('personalInflation', () => {
  const week = (iso: string, total: number) => ({ week: iso, total, priced: 1 });

  it('compares the latest week with 13, 26 and 52 weeks before, when the series reaches them', () => {
    const weeks = [
      week('2026-11-30', 1050),
      week('2026-08-31', 1000), // 13 weeks before
      week('2026-06-01', 1100), // 26 weeks before
    ];
    expect(personalInflation(weeks)).toEqual([
      { months: 3, changePct: 5 },
      { months: 6, changePct: -4.5 },
    ]);
  });

  it('is empty without weeks', () => {
    expect(personalInflation([])).toEqual([]);
  });
});
