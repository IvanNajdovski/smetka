import { describe, expect, it } from 'vitest';
import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import type { IReceiptChainToday, IReceiptLineWithProduct, IReceiptWorthToday } from '@smetka/shared-types';

import { bestReceiptSaving, groupLinesByCategory, groupReceiptsByMonth, hasWeighedLines, receiptChainsToday, ReceiptTotalKindEnum, receiptTotalKind } from './receipts';

describe('receiptTotalKind', () => {
  it('never calls a sum of the lines "paid"', () => {
    const { Ok, TotalMismatch, Manual } = ReceiptParseStatusEnum;
    expect(receiptTotalKind({ parseStatus: Ok, total: 100, lineCount: 2 })).toBe(ReceiptTotalKindEnum.Paid);
    expect(receiptTotalKind({ parseStatus: TotalMismatch, total: 100, lineCount: 2 })).toBe(ReceiptTotalKindEnum.Printed);
    expect(receiptTotalKind({ parseStatus: Manual, total: 100, lineCount: 2 })).toBe(ReceiptTotalKindEnum.Estimated);
    expect(receiptTotalKind({ parseStatus: Manual, total: 100, lineCount: 0 })).toBe(ReceiptTotalKindEnum.Printed);
    expect(receiptTotalKind({ parseStatus: Manual, total: 0, lineCount: 0 })).toBe(ReceiptTotalKindEnum.Unknown);
  });
});

describe('bestReceiptSaving', () => {
  const chain = (name: string, saving: number, compared: number) =>
    ({ chainId: name, name, slug: name, total: 1, found: compared, saving, compared }) as IReceiptChainToday;
  const worth = (chains: IReceiptChainToday[]) => ({ paid: 1245, atChain: 1190, atChainLines: 10, matchedLines: 10, chains }) as IReceiptWorthToday;

  it('takes the biggest saving that covers at least half the products', () => {
    expect(bestReceiptSaving(worth([chain('a', 20, 9), chain('b', 65, 5), chain('c', 200, 4)]))?.name).toBe('b');
  });

  it('says nothing when no chain is cheaper today', () => {
    expect(bestReceiptSaving(worth([chain('a', -5, 9), chain('b', 0, 10)]))).toBeUndefined();
    expect(bestReceiptSaving(undefined)).toBeUndefined();
  });
});

describe('receiptChainsToday', () => {
  const chain = { chainId: 'a', name: 'a', slug: 'a', total: 1125, found: 9, saving: 65, compared: 9 };

  it("compares with the receipt's own chain today, not with what was paid", () => {
    const worth = { day: '', paid: 1245, atChain: 1190, atChainLines: 9, cheapest: 0, cheapestLines: 9, matchedLines: 10, chains: [chain] };
    expect(receiptChainsToday(worth)).toMatchObject({ base: 1190, isAgainstPaid: false, chains: [{ total: 1125 }] });
  });

  it('falls back to what was paid with no price at its own chain today', () => {
    const worth = { day: '', paid: 1245, atChain: 1245, atChainLines: 0, cheapest: 0, cheapestLines: 9, matchedLines: 10, chains: [{ ...chain, saving: 0, compared: 0 }] };
    expect(receiptChainsToday(worth)).toMatchObject({ base: 1245, isAgainstPaid: true, chains: [{ total: 1125 }] });
    expect(bestReceiptSaving(worth)).toBeUndefined();
  });
});

describe('hasWeighedLines', () => {
  it('counts only matched lines sold by weight', () => {
    const line = (goldProductId: string | undefined, qty: number) => ({ goldProductId, qty }) as IReceiptLineWithProduct;
    expect(hasWeighedLines([line('milk', 2), line('bananas', 0.574)])).toBe(true);
    expect(hasWeighedLines([line('milk', 2), line(undefined, 0.574)])).toBe(false);
  });
});

describe('groupReceiptsByMonth', () => {
  it('keeps the order and starts a group per month', () => {
    const rows = [{ m: '2026-12', n: 1 }, { m: '2026-12', n: 2 }, { m: '2026-11', n: 3 }];
    expect(groupReceiptsByMonth(rows, (r) => r.m).map((g) => [g.month, g.data.length])).toEqual([['2026-12', 2], ['2026-11', 1]]);
  });
});

describe('groupLinesByCategory', () => {
  const line = (id: string, lineTotal: number, category?: string) => ({
    id,
    lineTotal,
    ...(category ? { category: { id: category, name: category } } : {}),
  });

  it('puts the department most was spent on first and lines without one last', () => {
    const groups = groupLinesByCategory([line('a', 900), line('b', 10.1, 'dairy'), line('c', 60, 'meat'), line('d', 20.2, 'dairy')]);
    expect(groups.map((g) => [g.key, g.total, g.lines.map((l) => l.id)])).toEqual([
      ['meat', 60, ['c']],
      ['dairy', 30.3, ['b', 'd']],
      ['other', 900, ['a']],
    ]);
  });

  it('has no groups without lines', () => {
    expect(groupLinesByCategory([])).toEqual([]);
  });
});
