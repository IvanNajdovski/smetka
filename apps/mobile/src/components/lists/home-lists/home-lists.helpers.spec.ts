import type { IShopPlan, IShopPlanItem, IShopPlanResult, IShopPlanStore } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';

import { marketsRows } from './home-lists.helpers';

const item = (id: string, price?: number) => ({ goldProductId: id, name: id, price }) as IShopPlanItem;
const products = ['milk', 'bread', 'eggs'].map((id) => item(id));
const store = (id: string, prices: Record<string, number>, bought = Object.keys(prices)) =>
  ({
    storeId: id,
    name: id,
    chain: { id, slug: id, name: id },
    items: bought.map((p) => item(p, prices[p])),
    subtotal: bought.reduce((sum, p) => sum + prices[p], 0),
    offers: Object.entries(prices).map(([goldProductId, price]) => ({ goldProductId, price })),
  }) as unknown as IShopPlanStore;
const plan = (maxStores: number, stores: IShopPlanStore[], km?: number): IShopPlan => {
  const has = new Set(stores.flatMap((s) => s.items.map((i) => i.goldProductId)));
  return {
    maxStores,
    stores,
    total: stores.reduce((sum, s) => sum + s.subtotal, 0),
    missing: products.filter((p) => !has.has(p.goldProductId)),
    ...(km === undefined ? {} : { trip: { km, method: 'road' } }),
  } as IShopPlan;
};
const result = (...plans: IShopPlan[]) => ({ products, plans, others: [] }) as unknown as IShopPlanResult;

const A = { milk: 100, bread: 50, eggs: 150 };
const one = plan(1, [store('a', A)], 2);
const two = plan(2, [store('a', A, ['milk', 'bread']), store('b', { eggs: 110 })], 3.5);

describe('marketsRows', () => {
  it('says what two and three markets save against one', () => {
    const three = plan(3, [store('a', A, ['bread']), store('b', { eggs: 110 }), store('c', { milk: 80 })]);
    expect(marketsRows(result(one, two, three)).map((r) => [r.plan.stores.length, r.saved, r.extraKm])).toEqual([
      [1, undefined, undefined],
      [2, 40, 1.5],
      [3, 60, undefined],
    ]);
  });

  it('leaves out a trip that is no better than the one before it', () => {
    const same = plan(3, [store('a', A, ['bread']), store('b', { eggs: 110 }), store('c', { milk: 100 })]);
    expect(marketsRows(result(one, two, same))).toHaveLength(2);
    // the API's "up to two" can be the one market again
    expect(marketsRows(result(one, { ...one, maxStores: 2 }))).toHaveLength(1);
  });

  it('counts the products added instead of a saving when the baskets differ', () => {
    const fewer = plan(1, [store('a', { milk: 100, bread: 50 })]);
    const [, row] = marketsRows(result(fewer, two));
    expect(row).toMatchObject({ adds: 1 });
    expect(row.saved).toBeUndefined();
    // cheaper only because it lacks the eggs
    const lacking = plan(2, [store('a', { milk: 100 }), store('b', { bread: 40 })]);
    expect(marketsRows(result(one, lacking))).toHaveLength(1);
  });

  it('is empty with no answer or no store', () => {
    expect(marketsRows(undefined)).toEqual([]);
    expect(marketsRows(result(plan(1, [])))).toEqual([]);
  });
});
