import type { IReceiptLineWithProduct } from '@smetka/shared-types';
import { test, expect } from 'vitest';
import { receiptAdditions } from '@smetka/api-client';

import { listEstimate, restockInterval, unitCost } from './shopping.helpers';

const line = (goldProductId: string, qty: number) =>
  ({ goldProductId, qty, rawString: goldProductId }) as IReceiptLineWithProduct;
const milk = { id: 'milk', name: 'milk', addedAt: 10, qty: 2, checked: true };
test('cart estimates count quantities and expose gaps', () => {
  expect(
    listEstimate(
      [milk, { ...milk, id: 'tea', checked: false }, { ...milk, id: 'coffee' }],
      new Map([
        ['milk', 50],
        ['tea', 30],
      ]),
    ),
  ).toEqual({ done: 2, basket: 100, total: 160, missing: 1 });
});
test('buy again combines whole quantities and preserves current list entries', () => {
  const additions = receiptAdditions(
    [line('milk', 4), line('juice', 1), line('juice', 2), line('fruit', 0.75), line('', 1)],
    [milk],
  );
  expect(additions).toMatchObject([{ id: 'juice', qty: 3, checked: false }]);
  expect(receiptAdditions([line('juice', 1)], Array(60).fill(milk))).toEqual([]);
});
test('restock suggestions require a recent consistent interval', () => {
  const days = ['2026-11-21', '2026-11-14', '2026-11-07'];
  expect(restockInterval(days, Date.parse('2026-11-28'))).toBe(7);
  expect(restockInterval(days, Date.parse('2026-11-23'))).toBeUndefined();
  expect(restockInterval(days, Date.parse('2026-12-25'))).toBeUndefined();
  expect(restockInterval([...days, '2026-09-01'], Date.parse('2026-11-28'))).toBeUndefined();
  expect(restockInterval(days.slice(1), Date.parse('2026-11-28'))).toBeUndefined();
});
test('unit prices include all packs and ignore unsupported sizes', () => {
  expect(unitCost(90, { value: 250, unit: 'ml', packageSize: 2 })).toEqual({ unit: 'l', price: 180 });
  expect(unitCost(90, { value: 1500, unit: 'g', packageSize: 1 })).toEqual({ unit: 'kg', price: 60 });
  expect(unitCost(90, { value: 0, unit: 'kg', packageSize: 1 })).toBeUndefined();
});
