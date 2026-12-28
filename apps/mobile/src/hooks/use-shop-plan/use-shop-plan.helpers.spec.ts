import type { IShopPlanResult } from '@smetka/shared-types';
import { QueryClient, dehydrate, hydrate } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import { isKeptOffline, pickKept } from '@/utils/helpers/offline-cache.helpers';

import { basketSpent, isPlanOld, lastPlanFor, planForChoice, type TShopTrip } from './use-shop-plan.helpers';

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
  const milk = { id: 'milk', qty: 1 };
  const eggs = { id: 'eggs', qty: 2 };
  const skopje = { lat: 41.996, lng: 21.431, items: [milk, eggs] };
  const plan = (name: string) => ({ day: name }) as IShopPlanResult;
  const asked = (input: object, name: string, dataUpdatedAt: number) => ({
    queryKey: ['shop', 'plan', input],
    state: { data: plan(name), dataUpdatedAt },
  });

  it('finds the latest plan for the same lines, whatever the order', () => {
    const loaded = [asked(skopje, 'new', 2), asked({ ...skopje, items: [eggs, milk] }, 'old', 1)];
    expect(lastPlanFor(loaded, skopje)).toEqual({ result: plan('new'), at: 2 });
    expect(lastPlanFor([...loaded].reverse(), skopje)?.at).toBe(2);
  });

  it.each([
    ['another town', { ...skopje, lat: 41.117, lng: 20.801 }],
    ['a named town', { town: 'Охрид', items: skopje.items }],
    ['another distance', { ...skopje, maxKm: 3 as const }],
    ['a market left out since', { ...skopje, excludeChainIds: ['kam'] }],
    ['another amount', { ...skopje, items: [milk, { ...eggs, qty: 3 }] }],
  ])('is no answer for %s', (_name, input) => {
    expect(lastPlanFor([asked(skopje, 'skopje', 1)], input)).toBeUndefined();
  });

  it('takes the phone moving a little for the same place', () => {
    expect(lastPlanFor([asked(skopje, 'skopje', 1)], { ...skopje, lat: 41.999 })?.at).toBe(1);
  });

  it('is the latest after a restart too', () => {
    const now = Date.now();
    const before = new QueryClient();
    before.setQueryData(['shop', 'plan', skopje], plan('old'), { updatedAt: now - 5000 });
    before.setQueryData(['shop', 'plan', { ...skopje, lat: 41.997 }], plan('new'), { updatedAt: now });
    const after = new QueryClient();
    const kept = pickKept(dehydrate(before, { shouldDehydrateQuery: isKeptOffline }).queries, now);
    hydrate(after, JSON.parse(JSON.stringify({ mutations: [], queries: kept })));
    const cache = after.getQueryCache().findAll({ queryKey: ['shop', 'plan'] });
    expect(cache).toHaveLength(2);
    expect(lastPlanFor(cache, { ...skopje, lat: 41.998 })?.at).toBe(now);
  });
});

describe('isPlanOld', () => {
  const at = (day: number, hours: number, minutes = 0) => new Date(2026, 11, day, hours, minutes);

  it.each([
    ['five minutes later', at(28, 12, 5), false, false],
    ['a quarter of an hour later', at(28, 12, 15), false, true],
    ['the same day, a trip under way', at(28, 18), true, false],
    ['the next day, a trip under way', at(29, 9), true, true],
  ])('%s', (_name, now, isShopping, expected) => {
    expect(isPlanOld(at(28, 12).getTime(), now, isShopping)).toBe(expected);
  });
});

describe('planForChoice', () => {
  // KAM Михаил Чаков has more of the list, Христо Татарчев is nearer
  const kam = (storeId: string, distanceKm: number, prices: Record<string, number>, closest?: unknown) => ({
    storeId, name: storeId, distanceKm, closest, chain: { id: 'kam', slug: 'kam', name: 'KAM' },
    items: Object.keys(prices).map((id) => ({ goldProductId: id, name: id, price: prices[id] })),
    subtotal: 0, foundCount: Object.keys(prices).length,
    offers: Object.entries(prices).map(([goldProductId, price]) => ({ goldProductId, price })),
  });
  const cakov = kam('cakov', 2.4, { milk: 60, bread: 40 }, kam('tatarcev', 1.3, { milk: 65 }));
  const products = ['milk', 'bread'].map((id) => ({ goldProductId: id, name: id }));
  const result = {
    area: 'nearby', products, others: [],
    plans: [{ maxStores: 1, stores: [{ ...cakov, subtotal: 100 }], missing: [], total: 100 }],
  } as unknown as IShopPlanResult;

  it("moves a stop to its chain's nearest store, and back", () => {
    const near = planForChoice(result, undefined, { id: 'cakov', closest: ['kam'] });
    expect(near?.stores.map((s) => s.storeId)).toEqual(['tatarcev']);
    expect(near?.total).toBe(65);
    expect(near?.missing.map((m) => m.goldProductId)).toEqual(['bread']);
    expect(planForChoice(result, undefined, { id: 'cakov' })?.stores[0].storeId).toBe('cakov');
  });
});
