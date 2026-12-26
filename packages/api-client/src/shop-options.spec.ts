import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import { ShopPlanAreaEnum, ShopPreferenceEnum, type IShopPlan } from '@smetka/shared-types';

import { bestSplit, chainPlans, compareTrips, extraTravel, sharedBasketStore, shareOut, shopOptions, shopReason } from './shop-options';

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
  // no measured trips (a town): the split is never the answer on its own, it's the line under it
  assert.equal(answer.recommended, answer.single);
  assert.equal(answer.alternative?.kind, 'more');
  assert.equal(answer.alternative?.plan, both);
  assert.deepEqual(answer.alternative?.adds?.map((i) => i.goldProductId), ['8', '9']);
  assert.equal(answer.alternative?.extraKm, undefined);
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

// docs/shopping-flow.md, section 2 and acceptance checks 8, 12 and 13
const store = (storeId: string, prices: Record<string, number>, trip?: { km: number; method: 'road' | 'straight' }) => ({
  storeId,
  name: storeId,
  chain: { id: storeId, name: storeId, slug: storeId },
  subtotal: 0,
  foundCount: Object.keys(prices).length,
  items: [],
  offers: Object.entries(prices).map(([goldProductId, price]) => ({ goldProductId, price })),
  trip,
});
const basket = ['milk', 'bread'].map((name) => ({ goldProductId: name, name }));
const road = (km: number) => ({ km, method: 'road' as const });

test('a cheaper split 7.5 km farther stays the line under the one store', () => {
  const kam = store('KAM', { milk: 850, bread: 1000 }, road(0.5));
  const vero = store('Vero', { milk: 650, bread: 1100 });
  const one = { maxStores: 1, ...shareOut([kam], basket), trip: road(0.5) };
  const two = { maxStores: 2, ...shareOut([kam, vero], basket), trip: road(8) };
  const answer = shopOptions({ area: ShopPlanAreaEnum.Nearby, products: basket, plans: [one, two], others: [vero] });
  assert.equal(answer.recommended, one);
  assert.equal(answer.mixRecommended, false);
  assert.deepEqual(
    { kind: answer.alternative?.kind, saved: answer.alternative?.saved, km: answer.alternative?.extraKm },
    { kind: 'save', saved: 200, km: 7.5 },
  );
  // the same split within 2 km is the answer, and the line offers the one store back
  const near = shopOptions({ area: ShopPlanAreaEnum.Nearby, products: basket, plans: [one, { ...two, trip: road(1.5) }], others: [vero] });
  assert.equal(near.mixRecommended, true);
  assert.deepEqual({ kind: near.alternative?.kind, km: near.alternative?.extraKm }, { kind: 'single', km: -1 });
});

test('a split for one missing product obeys the same travel rule', () => {
  const kam = store('KAM', { milk: 850, bread: 1000 }, road(0.5));
  const vero = store('Vero', { formula: 900 });
  const products = [...basket, { goldProductId: 'formula', name: 'formula' }];
  const one = { maxStores: 1, ...shareOut([kam], products), trip: road(0.5) };
  const two = { maxStores: 2, ...shareOut([kam, vero], products), trip: road(8) };
  const far = shopOptions({ area: ShopPlanAreaEnum.Nearby, products, plans: [one, two], others: [vero] });
  assert.equal(far.recommended, one);
  assert.equal(far.alternative?.kind, 'more');
  assert.deepEqual(far.alternative?.adds?.map((i) => i.goldProductId), ['formula']);
  const near = shopOptions({ area: ShopPlanAreaEnum.Nearby, products, plans: [one, { ...two, trip: road(1.5) }], others: [vero] });
  assert.equal(near.recommended?.stores.length, 2);
});

test('road and straight-line trips are never compared', () => {
  assert.equal(extraTravel({ trip: road(3) } as never, { km: 1, method: 'straight' }), undefined);
  assert.deepEqual(extraTravel({ trip: road(3) } as never, road(1)), { km: 2, method: 'road' });
});

// acceptance check 17: the three preferences on one basket
test('Balanced, Cheapest basket and Closest market each pick their own answer', () => {
  const near = store('Near', { milk: 525, bread: 525 }, road(0.5));
  const far = store('Far', { milk: 500, bread: 500 }, road(2));
  const other = store('Other', { milk: 460, bread: 600 });
  const one = { maxStores: 1, ...shareOut([far], basket), trip: road(2) };
  const two = { maxStores: 2, ...shareOut([far, other], basket), trip: road(3) };
  assert.equal(one.total, 1000);
  assert.equal(two.total, 960);
  const result = { area: ShopPlanAreaEnum.Nearby, products: basket, plans: [one, two], others: [near, other] };
  const balanced = shopOptions(result, ShopPreferenceEnum.Balanced);
  assert.equal(balanced.recommended, one);
  const cheapest = shopOptions(result, ShopPreferenceEnum.Cheapest);
  assert.equal(cheapest.mixRecommended, true);
  assert.equal(cheapest.recommended, two);
  assert.equal(cheapest.mix?.saved, 40);
  const closest = shopOptions(result, ShopPreferenceEnum.Closest);
  assert.equal(closest.primary, near);
  assert.equal(closest.mixRecommended, false);
  assert.equal(closest.recommended?.total, 1050);
  assert.equal(closest.distanceUnknown, false);
});

test('Cheapest basket keeps the 2 km limit, and Closest market without distances takes the cheapest', () => {
  const far = store('Far', { milk: 500, bread: 500 }, road(2));
  const other = store('Other', { milk: 460, bread: 600 });
  const one = { maxStores: 1, ...shareOut([far], basket), trip: road(2) };
  const two = { maxStores: 2, ...shareOut([far, other], basket), trip: road(5) };
  const result = { area: ShopPlanAreaEnum.Nearby, products: basket, plans: [one, two], others: [other] };
  assert.equal(shopOptions(result, ShopPreferenceEnum.Cheapest).recommended, one);
  const town = store('Town', { milk: 520, bread: 520 });
  const unpinned = store('Cheap', { milk: 490, bread: 490 });
  const flat = shopOptions(
    { area: ShopPlanAreaEnum.Town, products: basket, plans: [{ maxStores: 1, ...shareOut([unpinned], basket) }], others: [town] },
    ShopPreferenceEnum.Closest,
  );
  assert.equal(flat.primary?.storeId, 'Cheap');
  assert.equal(flat.distanceUnknown, true);
});

test('the suggestion says why it is the one', () => {
  const kam = store('KAM', { milk: 850, bread: 1000 }, road(0.5));
  const vero = store('Vero', { milk: 650, bread: 1100 });
  const one = { maxStores: 1, ...shareOut([kam], basket), trip: road(0.5) };
  const two = { maxStores: 2, ...shareOut([kam, vero], basket), trip: road(8) };
  const far = { area: ShopPlanAreaEnum.Nearby, products: basket, plans: [one, two], others: [vero] };
  // the split is too far: one store with everything
  assert.deepEqual(shopReason(far), { kind: 'complete' });
  // within 2 km the split is the answer: what it saves, for how far
  const near = { ...far, plans: [one, { ...two, trip: road(1.5) }] };
  assert.deepEqual(shopReason(near), { kind: 'split', saved: 200, extraKm: 1 });
  // a preferred chain wins, whatever the rule
  assert.deepEqual(shopReason(near, ShopPreferenceEnum.Balanced, ['Vero']), { kind: 'preferred' });
  assert.deepEqual(shopReason(far, ShopPreferenceEnum.Closest), { kind: 'closest' });
  assert.equal(shopReason(undefined), undefined);
});

test('a split that finds more says how many, and a short store says fullest', () => {
  const kam = store('KAM', { milk: 850, bread: 1000 }, road(0.5));
  const vero = store('Vero', { formula: 900 });
  const products = [...basket, { goldProductId: 'formula', name: 'formula' }];
  const one = { maxStores: 1, ...shareOut([kam], products), trip: road(0.5) };
  const two = { maxStores: 2, ...shareOut([kam, vero], products), trip: road(1.5) };
  const near = { area: ShopPlanAreaEnum.Nearby, products, plans: [one, two], others: [vero] };
  assert.deepEqual(shopReason(near), { kind: 'split', adds: 1, extraKm: 1 });
  assert.deepEqual(shopReason({ ...near, plans: [one, { ...two, trip: road(8) }] }), { kind: 'fullest' });
});

test('a shorter split says shorter, and Closest market without distances never claims closest', () => {
  const kam = store('KAM', { milk: 850, bread: 1000 }, road(3));
  const vero = store('Vero', { milk: 650, bread: 1100 });
  const one = { maxStores: 1, ...shareOut([kam], basket), trip: road(3) };
  const two = { maxStores: 2, ...shareOut([kam, vero], basket), trip: road(2.5) };
  const result = { area: ShopPlanAreaEnum.Nearby, products: basket, plans: [one, two], others: [vero] };
  assert.deepEqual(shopReason(result), { kind: 'split', saved: 200, extraKm: -0.5 });
  const town = store('Town', { milk: 520, bread: 520 });
  const unpinned = store('Cheap', { milk: 490, bread: 490 });
  const flat = { area: ShopPlanAreaEnum.Town, products: basket, plans: [{ maxStores: 1, ...shareOut([unpinned], basket) }], others: [town] };
  assert.deepEqual(shopReason(flat, ShopPreferenceEnum.Closest), { kind: 'complete' });
});

describe('late in the day', () => {
  const until = (closes?: string) => (closes ? { date: '2026-12-28', state: 'open' as const, closes, isUsual: false } : undefined);
  const late = new Date(2026, 11, 28, 21, 30);
  const result = (kamCloses?: string, veroCloses?: string, ramCloses?: string, ramSells: Record<string, number> = { milk: 900, bread: 1200 }) => {
    const kam = { ...store('KAM', { milk: 850, bread: 1000 }, road(0.5)), openDay: until(kamCloses) };
    const vero = { ...store('Vero', { milk: 650, bread: 1100 }, road(1)), openDay: until(veroCloses) };
    const ramstore = { ...store('Ramstore', ramSells, road(2)), openDay: until(ramCloses) };
    const one = { maxStores: 1, ...shareOut([kam], basket), trip: road(0.5) };
    const two = { maxStores: 2, ...shareOut([kam, vero], basket), trip: road(1.5) };
    return { area: ShopPlanAreaEnum.Nearby, products: basket, plans: [one, two], others: [vero, ramstore] };
  };
  const names = (r: ReturnType<typeof result>, now = late) =>
    shopOptions(r, ShopPreferenceEnum.Balanced, now).recommended?.stores.map((s) => s.chain.name);

  test('a shut pick gives way to a store known to be open, and says so', () => {
    const r = result('21:00', undefined, '22:00');
    assert.deepEqual(names(r), ['Ramstore']);
    assert.deepEqual(shopReason(r, ShopPreferenceEnum.Balanced, [], late), { kind: 'openNow', shut: 'KAM' });
    assert.equal(shopOptions(r, ShopPreferenceEnum.Balanced, late).alternative, undefined);
    // before closing time: the usual split
    assert.deepEqual(names(r, new Date(2026, 11, 28, 20, 59)), ['KAM', 'Vero']);
  });

  test('never to a store with unknown hours, or one that finds under half', () => {
    assert.deepEqual(names(result('21:00')), ['KAM', 'Vero']);
    assert.deepEqual(names(result('21:00', undefined, '22:00', {})), ['KAM', 'Vero']);
  });

  test('a split with a shut second stop is one store', () => {
    const r = result('22:00', '21:00');
    assert.deepEqual(names(r), ['KAM']);
    assert.deepEqual(shopReason(r, ShopPreferenceEnum.Balanced, [], late), { kind: 'complete' });
  });

  test('stays as it was when planning for another day, or for a preferred chain', () => {
    const r = result('21:00', undefined, '22:00');
    assert.deepEqual(names({ ...r, closedStores: { mode: 'shown' } } as typeof r), ['KAM', 'Vero']);
    assert.deepEqual(shopReason(r, ShopPreferenceEnum.Balanced, ['KAM'], late), { kind: 'preferred' });
  });
});
