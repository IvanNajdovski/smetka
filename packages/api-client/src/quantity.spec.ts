import { expect, test } from 'vitest';

import { clampQty, formatWeight, gramsToQty, isWeighed, quantityLabel, stepQty, withByWeight } from './quantity';

const weight = (qty: number) => ({ qty, byWeight: true });

test('steps: a piece, 100 g below a kilo, 500 g above, on round steps', () => {
  expect([stepQty({ qty: 2 }, 1), stepQty({ qty: 2 }, -1), stepQty({ qty: 1 }, -1), stepQty({ qty: 99 }, 1)]).toEqual([3, 1, 0, 99]);
  expect([0.2, 0.9, 1, 0.35, 1.2].map((q) => stepQty(weight(q), 1))).toEqual([0.3, 1, 1.5, 0.4, 1.5]);
  expect([0.3, 1, 1.5, 0.35, 1.2, 0.1, 0.05].map((q) => stepQty(weight(q), -1))).toEqual([0.2, 0.9, 1, 0.3, 1, 0, 0]);
});

test('a fraction is a weight even before the flag is known', () => {
  expect([isWeighed({ qty: 0.3 }), isWeighed({ qty: 1 }), isWeighed(weight(1))]).toEqual([true, false, true]);
});

test('clamps to 10 g - 99 and drops float tails', () => {
  expect([clampQty(0.1 + 0.2), clampQty(0), clampQty(500), clampQty(NaN)]).toEqual([0.3, 0.01, 99, 1]);
});

test('typed grams', () => {
  expect(['350', ' 2500 ', '0', '5', '', '1,5', '100000'].map(gramsToQty)).toEqual([0.35, 2.5, undefined, undefined, undefined, undefined, undefined]);
});

test('labels per language', () => {
  expect([formatWeight(0.3), formatWeight(1.5), formatWeight(1.5, 'en'), formatWeight(1.5, 'sq'), formatWeight(1, 'en')]).toEqual([
    '300 г', '1,5 кг', '1.5 kg', '1,5 kg', '1 kg',
  ]);
  expect([quantityLabel({ qty: 1 }), quantityLabel({ qty: 2 }), quantityLabel(weight(1), 'en')]).toEqual([undefined, '2 ×', '1 kg']);
});

test('lines learn the flag from products, and keep their array otherwise', () => {
  const lines = [{ id: 'a' }, { id: 'b' }];
  expect(withByWeight(lines, [{ goldProductId: 'b', byWeight: true }])).toEqual([{ id: 'a' }, { id: 'b', byWeight: true }]);
  expect(withByWeight(lines, [{ goldProductId: 'a' }])).toBe(lines);
  expect(withByWeight(lines, undefined)).toBe(lines);
});
