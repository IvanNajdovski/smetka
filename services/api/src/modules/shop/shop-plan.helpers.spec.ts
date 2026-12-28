import { describe, expect, it } from 'vitest';

import { bestPlan, distanceKm, nearerStore, pickRadius, shortlistPerChain } from './shop-plan.helpers.js';
import type { IShopCandidate, TStorePrices } from './shop-plan.helpers.js';

const prices = (rows: Record<string, Record<string, number>>): TStorePrices =>
  new Map(Object.entries(rows).map(([store, p]) => [store, new Map(Object.entries(p))]));

describe('bestPlan', () => {
  const stores: IShopCandidate[] = [
    { id: 'kam1', chainId: 'kam' },
    { id: 'vero1', chainId: 'vero' },
    { id: 'spar1', chainId: 'spar' },
  ];
  const p = prices({
    kam1: { milk: 60, bread: 40, beer: 110 },
    vero1: { milk: 55, bread: 45 },
    spar1: { beer: 100, coffee: 300 },
  });
  const goods = ['milk', 'bread', 'beer', 'coffee'];

  it('one store: the one with the most products, then the cheapest', () => {
    const plan = bestPlan(stores, p, goods, 1)!;
    expect(plan.storeIds).toEqual(['kam1']);
    expect(plan.covered).toBe(3);
    expect(plan.total).toBe(210);
  });

  it('counts quantities in the total', () => {
    const plan = bestPlan(stores, p, goods, 1, new Map([['milk', 3]]))!;
    expect(plan.total).toBe(60 * 3 + 40 + 110);
  });

  it('a quantity can make the cheaper store for one product win', () => {
    // one each: KAM 100 vs Vero 100 tie on 2 items; 5 milks tip it to Vero
    const two: IShopCandidate[] = [
      { id: 'a', chainId: 'a' },
      { id: 'b', chainId: 'b' },
    ];
    const q = prices({ a: { milk: 60, bread: 40 }, b: { milk: 55, bread: 45 } });
    expect(bestPlan(two, q, ['milk', 'bread'], 1, new Map([['milk', 5]]))!.storeIds).toEqual(['b']);
    expect(bestPlan(two, q, ['milk', 'bread'], 1, new Map([['bread', 5]]))!.storeIds).toEqual(['a']);
  });

  it('two stores: covers everything, each product at the cheaper of the two', () => {
    const plan = bestPlan(stores, p, goods, 2)!;
    expect(plan.covered).toBe(4);
    expect(new Set(plan.storeIds)).toEqual(new Set(['kam1', 'spar1']));
    expect(plan.assignment.get('beer')).toBe('spar1');
    expect(plan.total).toBe(60 + 40 + 100 + 300);
  });

  it('three stores: milk moves to Vero, every store gets something', () => {
    const plan = bestPlan(stores, p, goods, 3)!;
    expect(plan.storeIds).toHaveLength(3);
    expect(plan.assignment.get('milk')).toBe('vero1');
    expect(plan.total).toBe(55 + 40 + 100 + 300);
  });

  it('a product goes only to a store that lists it, never to another store of the chain', () => {
    const plan = bestPlan(
      [
        { id: 'kamA', chainId: 'kam' },
        { id: 'kamB', chainId: 'kam' },
      ],
      prices({ kamA: { milk: 60 }, kamB: { bread: 40 } }),
      ['milk', 'bread'],
      3,
    )!;
    // never two stores of one chain: the plan picks one KAM and misses the other's product
    expect(plan.storeIds).toHaveLength(1);
    expect(plan.covered).toBe(1);
  });

  it('a store that would add nothing is left out', () => {
    const plan = bestPlan(
      [
        { id: 'a', chainId: 'x' },
        { id: 'b', chainId: 'y' },
      ],
      prices({ a: { milk: 50 }, b: { milk: 60 } }),
      ['milk'],
      3,
    )!;
    expect(plan.storeIds).toEqual(['a']);
  });

  it('on a price tie, the nearer store', () => {
    const plan = bestPlan(
      [
        { id: 'far', chainId: 'x', distanceKm: 5 },
        { id: 'near', chainId: 'y', distanceKm: 1 },
      ],
      prices({ far: { milk: 50 }, near: { milk: 50 } }),
      ['milk'],
      1,
    )!;
    expect(plan.storeIds).toEqual(['near']);
  });
});

describe('shortlistPerChain', () => {
  it("keeps a chain's stores with the most products, nearest first", () => {
    const list = shortlistPerChain(
      [
        { id: 'k1', chainId: 'kam', distanceKm: 3 },
        { id: 'k2', chainId: 'kam', distanceKm: 1 },
        { id: 'k3', chainId: 'kam', distanceKm: 0.5 },
        { id: 'k4', chainId: 'kam', distanceKm: 0.2 },
      ],
      prices({ k1: { a: 1, b: 1 }, k2: { a: 1, b: 1 }, k3: { a: 1 }, k4: {} }),
      2,
    );
    expect(list.map((s) => s.id)).toEqual(['k2', 'k1']);
  });
});

describe('nearerStore', () => {
  // KAM Михаил Чаков (2.4 km, more of the list) was called the closest while
  // Христо Татарчев was 1.3 km away
  const cakov = { id: 'cakov', chainId: 'kam', distanceKm: 2.4 };
  const tatarcev = { id: 'tatarcev', chainId: 'kam', distanceKm: 1.3 };
  const all = [cakov, tatarcev, { id: 'empty', chainId: 'kam', distanceKm: 0.5 }, { id: 'vero', chainId: 'vero', distanceKm: 1 }, { id: 'unpinned', chainId: 'kam' }];
  const p = prices({ cakov: { a: 1, b: 1 }, tatarcev: { a: 1 }, empty: {}, vero: { a: 1 }, unpinned: { a: 1 } });

  it("is the chain's nearest store with any of the products", () => {
    expect(nearerStore(cakov, all, p)?.id).toBe('tatarcev');
    expect(nearerStore({ id: 'unpinned', chainId: 'kam' }, all, p)?.id).toBe('tatarcev');
  });

  it('is none for the nearest one itself, or without distances', () => {
    expect(nearerStore(tatarcev, all, p)).toBeUndefined();
    expect(nearerStore({ id: 'x', chainId: 'kam' }, [{ id: 'unpinned', chainId: 'kam' }], p)).toBeUndefined();
  });
});

describe('pickRadius', () => {
  it('widens until 3 chains and everything findable are in reach', () => {
    const c: IShopCandidate[] = [
      { id: 'a', chainId: 'x', distanceKm: 1 },
      { id: 'b', chainId: 'y', distanceKm: 3 },
      { id: 'c', chainId: 'z', distanceKm: 7 },
      { id: 'd', chainId: 'w', distanceKm: 20 },
    ];
    const p = prices({ a: { milk: 1 }, b: { milk: 1 }, c: { bread: 1 }, d: { milk: 1 } });
    expect(pickRadius(c, p, [2, 4, 8, 15, 30])).toBe(8);
  });
});

describe('distanceKm', () => {
  it('Skopje to Bitola is about 115 km', () => {
    expect(Math.round(distanceKm(41.9981, 21.4254, 41.0297, 21.3292))).toBeGreaterThan(100);
  });
});
