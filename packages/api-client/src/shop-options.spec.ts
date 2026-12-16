import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ShopPlanAreaEnum, type IShopPlan } from '@smetka/shared-types';

import { bestSplit, chainPlans, compareTrips, sharedBasketStore, shareOut, shopOptions } from './shop-options';

const plan = (ids: string[], total: number, missing: string[] = []): IShopPlan => ({
  maxStores: ids.length,
  stores: ids.map((storeId) => ({ storeId })) as IShopPlan['stores'],
  total,
  missing: missing.map((goldProductId) => ({ goldProductId })) as IShopPlan['missing'],
});

test('a third stop for exclusive coffee beats a cheaper partial mix without claiming savings', () => {
  const one = plan(['a'], 600, ['bread', 'coffee']);
  const two = plan(['a', 'b'], 450, ['coffee']);
  const three = plan(['a', 'b', 'c'], 750);
  assert.deepEqual(bestSplit([one, two, three], one), { plan: three });
  assert.deepEqual(bestSplit([one, two], one), { plan: two });
});

test('with the same basket the mix still needs both savings thresholds', () => {
  const one = plan(['a'], 2000);
  assert.equal(bestSplit([one, plan(['a', 'b'], 1850)], one), undefined);
  const two = plan(['a', 'b'], 1800);
  assert.deepEqual(bestSplit([one, two], one), { plan: two, saved: 200 });
  const small = plan(['a'], 500);
  assert.equal(bestSplit([small, plan(['a', 'b'], 440)], small), undefined);
});

test('SPAR only keeps eight shared products and leaves two Stokomak exclusives on the list', () => {
  const products = Array.from({ length: 10 }, (_, i) => ({ goldProductId: String(i), name: String(i) }));
  const store = (storeId: string, count: number, price: number) => ({
    storeId,
    name: storeId,
    chain: { id: storeId, name: storeId, slug: storeId },
    subtotal: count * price,
    foundCount: count,
    items: products.slice(0, count),
    offers: products.slice(0, count).map(({ goldProductId }) => ({ goldProductId, price })),
  });
  const spar = store('SPAR', 8, 10);
  const stokomak = store('Stokomak', 10, 11);
  const primary = sharedBasketStore([stokomak, spar], products);
  assert.equal(primary, spar);
  const only = { maxStores: 1, ...shareOut([primary], products) };
  const both = { maxStores: 2, ...shareOut([spar, stokomak], products) };
  assert.deepEqual(bestSplit([only, both], only), { plan: both });
  assert.deepEqual(
    both.stores.map((s) => s.items.length),
    [8, 2],
  );
  const answer = shopOptions({
    area: ShopPlanAreaEnum.Town,
    products,
    plans: [{ maxStores: 1, ...shareOut([stokomak], products) }, both],
    others: [spar],
  });
  assert.equal(answer.recommended, both);
  assert.equal(answer.primary, spar);
  assert.deepEqual(answer.single, only);
  assert.equal(both.total, 102);
  assert.equal(only.total, 80);
  assert.deepEqual(only.missing, products.slice(8));
});

test('each chain keeps its shared items and adds up to two exclusive stops', () => {
  const products = ['milk', 'bread', 'coffee', 'tea'].map((name) => ({ goldProductId: name, name }));
  const store = (id: string, prices: Record<string, number>) => ({
    storeId: id,
    name: id,
    chain: { id, name: id, slug: id },
    subtotal: 0,
    foundCount: Object.keys(prices).length,
    items: [],
    offers: Object.entries(prices).map(([goldProductId, price]) => ({ goldProductId, price })),
  });
  const spar = store('SPAR', { milk: 10, bread: 20 });
  const vero = store('Vero', { milk: 12, bread: 21 });
  const stokomak = store('Stokomak', { coffee: 30, milk: 9 });
  const kam = store('KAM', { tea: 40 });
  const options = chainPlans([spar, vero, stokomak, kam], products);
  const trip = options.get('Vero')!;
  assert.deepEqual(
    trip.stores.map((s) => s.storeId),
    ['Vero', 'Stokomak', 'KAM'],
  );
  assert.deepEqual(
    trip.stores.map((s) => s.subtotal),
    [33, 30, 40],
  );
  assert.equal(trip.total, 103);
  assert.deepEqual(compareTrips(trip, options.get('SPAR')!), { found: 4, shared: 4, diff: 3 });
  assert.equal(options.get('SPAR')!.total, 100);
  assert.deepEqual(options.get('Stokomak')!.missing, [products[1]]);
  const only = shareOut([vero], products);
  assert.equal(only.total, 33);
  assert.deepEqual(only.missing, products.slice(2));
});
