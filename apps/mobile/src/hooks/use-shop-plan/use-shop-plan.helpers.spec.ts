import { describe, expect, it } from 'vitest';

import { basketSpent, type TShopTrip } from './use-shop-plan.helpers';

describe('basketSpent', () => {
  const items = [
    { id: 'a', qty: 2, checked: true },
    { id: 'b', qty: 1, checked: true },
    { id: 'c', qty: 1, checked: false },
    { id: 'd', qty: 1, checked: true },
  ];
  const trip = { total: 0, missing: [], stores: [{ items: [{ goldProductId: 'a', price: 50 }] }] } as unknown as TShopTrip;
  const lowest: Record<string, number> = { a: 40, b: 30, c: 99 };

  it('counts ticked lines at the trip store, else the lowest price, unknown as 0', () => {
    expect(basketSpent(items, trip, (id) => lowest[id])).toBe(2 * 50 + 30);
  });

  it('works with no trip', () => {
    expect(basketSpent(items, undefined, (id) => lowest[id])).toBe(2 * 40 + 30);
  });
});
