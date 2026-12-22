import type { IShopPlan, IShopPlanItem, IShopPlanResult, IShopPlanStore } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';

import { bestMarkets } from './home-lists.helpers';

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

const A = { milk: 100, bread: 80, eggs: 250 };
const one = plan(1, [store('a', A)], 2);
const two = plan(2, [store('a', A, ['milk', 'bread']), store('b', { eggs: 180 })], 3.5);
const three = (milk: number) => plan(3, [store('a', A, ['bread']), store('b', { eggs: 180 }), store('c', { milk })]);

describe('bestMarkets', () => {
  it('takes two markets when they save enough, with the extra travel', () => {
    expect(bestMarkets(result(one, two))).toEqual({ plan: two, saved: 70, extraKm: 1.5 });
  });

  it('adds a third only when it saves enough more', () => {
    expect(bestMarkets(result(one, two, three(90)))?.plan).toBe(two);
    expect(bestMarkets(result(one, two, three(40)))).toMatchObject({ plan: { maxStores: 3 }, saved: 130 });
  });

  it('stays at one market when more would save little, or are the same one', () => {
    const little = plan(2, [store('a', A, ['milk', 'bread']), store('b', { eggs: 210 })]);
    expect(bestMarkets(result(one, little))).toEqual({ plan: one });
    expect(bestMarkets(result(one, { ...one, maxStores: 2 }))).toEqual({ plan: one });
    // three can be worth it when two weren't
    expect(bestMarkets(result(one, little, three(60)))).toMatchObject({ saved: 110 });
  });

  it('counts the products added instead of a saving when the baskets differ', () => {
    const fewer = plan(1, [store('a', { milk: 100, bread: 80 })]);
    const best = bestMarkets(result(fewer, two));
    expect(best).toMatchObject({ plan: two, adds: 1 });
    expect(best?.saved).toBeUndefined();
    // cheaper only because it lacks the eggs
    const lacking = plan(2, [store('a', { milk: 100 }), store('b', { bread: 40 })]);
    expect(bestMarkets(result(one, lacking))).toEqual({ plan: one });
  });

  it('is undefined with no answer or no store', () => {
    expect(bestMarkets(undefined)).toBeUndefined();
    expect(bestMarkets(result(plan(1, [])))).toBeUndefined();
  });
});
