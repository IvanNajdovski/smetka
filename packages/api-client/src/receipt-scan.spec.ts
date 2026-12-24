import type { IReceiptLineWithProduct } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';

import {
  FOLLOW_ALL,
  openReviewLine,
  receiptGap,
  REVIEW_START,
  scanReview,
  spendingColumns,
  togglePicked,
  toggleReviewLine,
} from './receipt-scan';

const line = (goldProductId: string | undefined, lineTotal: number) => ({ goldProductId, lineTotal }) as IReceiptLineWithProduct;
const lines = [line('milk', 70), line('bread', 40), line('milk', 70), line(undefined, 20)];

describe('scanReview', () => {
  it('counts a product printed twice once and names the unpicked ones', () => {
    const review = scanReview({ lines }, togglePicked(FOLLOW_ALL, 'bread'));
    expect(review).toMatchObject({ productCount: 2, pickedCount: 1, notFollowed: ['bread'] });
    expect([review.unmatched.length, review.matched.length]).toEqual([1, 3]);
  });

  it('keeps a product matched after "none" out as well', () => {
    const none = { isAll: false, except: [] };
    expect(scanReview({ lines: [...lines, line('eggs', 90)] }, none).pickedCount).toBe(0);
    expect(scanReview({ lines }, togglePicked(none, 'milk')).notFollowed).toEqual(['bread']);
  });
});

describe('openReviewLine', () => {
  const ids = ['a', 'b', 'c'];

  it('opens the first line, and the next one once it has a product', () => {
    expect(openReviewLine(REVIEW_START, ids)).toBe('a');
    expect(openReviewLine(REVIEW_START, ['b', 'c'])).toBe('b');
    expect(openReviewLine(REVIEW_START, [])).toBeUndefined();
  });

  it('keeps one open, and after a pick skips the lines moved on from', () => {
    const review = toggleReviewLine(REVIEW_START, ids, 'b');
    expect(openReviewLine(review, ids)).toBe('b');
    expect(openReviewLine(review, ['a', 'c'])).toBe('c');
    expect(openReviewLine(review, ['a'])).toBeUndefined();
  });

  it('opens nothing by itself after the user closes a line', () => {
    const closed = toggleReviewLine(REVIEW_START, ids, 'a');
    expect(openReviewLine(closed, ids)).toBeUndefined();
    expect(openReviewLine(toggleReviewLine(closed, ids, 'a'), ids)).toBe('a');
  });
});

describe('receiptGap', () => {
  it('is what the lines miss, or have too much of', () => {
    expect(receiptGap({ lines, total: 230.1 })).toEqual({ linesTotal: 200, gap: 30.1 });
    expect(receiptGap({ lines, total: 180 }).gap).toBe(-20);
  });
});

describe('spendingColumns', () => {
  const month = (m: string, total: number) => ({ month: m, total, receiptCount: 1 });

  it('fills the months without a receipt, over the year end, up to this one', () => {
    const columns = spendingColumns([month('2026-11', 200), month('2026-12', 100), month('2027-02', 50)], '2027-02');
    expect(columns.map((c) => [c.month, c.total, c.share, c.changePct])).toEqual([
      ['2026-11', 200, 1, undefined],
      ['2026-12', 100, 0.5, -50],
      ['2027-01', 0, 0, -100],
      ['2027-02', 50, 0.25, undefined],
    ]);
  });

  it('shows at most a year, and this month alone without receipts', () => {
    expect(spendingColumns([month('2020-01', 5)], '2026-12')).toHaveLength(12);
    expect(spendingColumns([], '2026-12')).toEqual([
      { month: '2026-12', total: 0, receiptCount: 0, share: 0, previousTotal: undefined, changePct: undefined },
    ]);
  });
});
