import type { IShopPlanResult } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';

import { basketSpent, lastPlanFor, type TShopTrip } from './use-shop-plan.helpers';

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

describe('lastPlanFor', () => {
  const plan = (town: string) => ({ town }) as IShopPlanResult;
  const asked = (lat: number, ...items: { id: string; qty: number }[]) => ['shop', 'plan', { lat, items }];
  const milk = { id: 'milk', qty: 1 };
  const eggs = { id: 'eggs', qty: 2 };

  it('finds the newest plan for the same lines, wherever it was asked from', () => {
    const loaded = [
      [asked(1, milk, eggs), plan('old')],
      [asked(2, eggs, milk), plan('new')],
      [asked(3, milk), plan('other lines')],
      [asked(4, milk, eggs), undefined],
    ] as const;
    expect(lastPlanFor(loaded, [milk, eggs])?.town).toBe('new');
    expect(lastPlanFor(loaded, [milk, { ...eggs, qty: 3 }])).toBeUndefined();
  });
});
