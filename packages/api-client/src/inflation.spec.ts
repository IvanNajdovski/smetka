import { describe, expect, it } from 'vitest';
import type { IChainInflation } from '@smetka/shared-types';

import { chainInflationRows, inflationMonths, InflationPickEnum, monthsOfReceipts, personalInflation, pickChainInflation, signedPct } from './inflation';

const NOW = new Date(2026, 11, 3); // 3 Dec 2026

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

const chain = (name: string, change3?: number, more: Partial<IChainInflation> = {}): IChainInflation => ({
  chainId: name,
  name,
  slug: name,
  periods: change3 === undefined ? [] : [{ months: 3, changePct: change3, products: 30, totalHere: 1, totalUsual: 1 }],
  noHistoryMonths: change3 === undefined ? [3] : [],
  ...more,
});
const data = (...chains: IChainInflation[]) => ({ products: 60, chains });
const names = (rows: { chain: IChainInflation; reason?: InflationPickEnum }[]) => rows.map((r) => [r.chain.name, r.reason]);

describe('chain inflation', () => {
  it('offers only the periods some chain has a figure for', () => {
    expect(inflationMonths(undefined)).toEqual([]);
    expect(inflationMonths(data(chain('tinex')))).toEqual([]);
    expect(inflationMonths(data(chain('tinex'), chain('vero', 6.3)))).toEqual([3]);
  });

  it('lists the chain that rose least first and the ones without history last', () => {
    const rows = chainInflationRows(data(chain('tinex'), chain('vero', 6.3), chain('spar', -2)), 3);
    expect(rows.map((r) => r.chain.name)).toEqual(['spar', 'vero', 'tinex']);
    // too few products, not too little history: left out
    expect(chainInflationRows(data(chain('viola', undefined, { noHistoryMonths: [] })), 3)).toEqual([]);
  });

  it('picks the usual chain, the one that rose least and the one that rose most', () => {
    const picks = pickChainInflation(
      data(chain('stokomak', 7.4), chain('kam', 2.1), chain('vero', 6.3, { isUsual: true }), chain('spar', -2), chain('tinex')),
      3,
    );
    expect(names(picks)).toEqual([
      ['spar', InflationPickEnum.Least],
      ['vero', InflationPickEnum.Usual],
      ['stokomak', InflationPickEnum.Most],
    ]);
  });

  it('fills up to three when the usual chain also rose most', () => {
    const picks = pickChainInflation(data(chain('vero', 6.3, { isUsual: true }), chain('kam', 2.1), chain('spar', -2), chain('zito', 3)), 3);
    expect(names(picks)).toEqual([
      ['spar', InflationPickEnum.Least],
      ['kam', undefined],
      ['vero', InflationPickEnum.Usual],
    ]);
  });

  it('claims no least or most for one chain, and is empty without any', () => {
    expect(names(pickChainInflation(data(chain('kam', 2.1)), 3))).toEqual([['kam', undefined]]);
    expect(pickChainInflation(data(chain('tinex')), 3)).toEqual([]);
    expect(pickChainInflation(undefined, 3)).toEqual([]);
  });
});

describe('signedPct', () => {
  it('writes the sign and the decimal of the language', () => {
    expect(signedPct(6.3, 'en')).toBe('+6.3%');
    expect(signedPct(-1.4, 'mk')).toBe('−1,4%');
    expect(signedPct(0, 'sq')).toBe('0%');
  });
});
