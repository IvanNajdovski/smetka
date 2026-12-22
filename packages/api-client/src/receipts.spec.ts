import { describe, expect, it } from 'vitest';
import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import type { IReceiptChainToday, IReceiptWorthToday } from '@smetka/shared-types';

import { bestReceiptSaving, groupReceiptsByMonth, ReceiptTotalKindEnum, receiptTotalKind } from './receipts';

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
  const worth = (chains: IReceiptChainToday[]) => ({ matchedLines: 10, chains }) as IReceiptWorthToday;

  it('takes the biggest saving that covers at least half the products', () => {
    expect(bestReceiptSaving(worth([chain('a', 20, 9), chain('b', 65, 5), chain('c', 200, 4)]))?.name).toBe('b');
  });

  it('says nothing when no chain is cheaper today', () => {
    expect(bestReceiptSaving(worth([chain('a', -5, 9), chain('b', 0, 10)]))).toBeUndefined();
    expect(bestReceiptSaving(undefined)).toBeUndefined();
  });
});

describe('groupReceiptsByMonth', () => {
  it('keeps the order and starts a group per month', () => {
    const rows = [{ m: '2026-12', n: 1 }, { m: '2026-12', n: 2 }, { m: '2026-11', n: 3 }];
    expect(groupReceiptsByMonth(rows, (r) => r.m).map((g) => [g.month, g.data.length])).toEqual([['2026-12', 2], ['2026-11', 1]]);
  });
});
