import type { IShopPlan, IShopPlanItem, IShopPlanStore } from '@smetka/shared-types';

import { SPLIT_MIN_DENARS, SPLIT_MIN_SHARE } from './shop-plan-panel.constants';

// the location leaves the device rounded to ~100 m: enough to find the
// nearest stores, not the user's door
export const roundCoordinate = (value: number): number => Math.round(value * 1000) / 1000;

// the trip's stores with the products shared out again: each chosen product
// at the cheapest of these stores that lists it (the nearer one on a tie),
// as the API does; what none lists is missing. Used when a stop switches to
// its chain's closest store, so its products move to the other stops.
export const shareOut = (
  stores: IShopPlanStore[],
  products: IShopPlanItem[],
): { stores: IShopPlanStore[]; missing: IShopPlanItem[]; total: number } => {
  const byStore = new Map<string, IShopPlanItem[]>(stores.map((s) => [s.storeId, []]));
  const missing: IShopPlanItem[] = [];
  for (const product of products) {
    let best: { store: IShopPlanStore; price: number; regularPrice?: number } | undefined;
    for (const store of stores) {
      const offer = store.offers.find((o) => o.goldProductId === product.goldProductId);
      if (!offer) continue;
      const nearer = (store.distanceKm ?? Infinity) < (best?.store.distanceKm ?? Infinity);
      if (!best || offer.price < best.price || (offer.price === best.price && nearer)) {
        best = { store, price: offer.price, regularPrice: offer.regularPrice };
      }
    }
    if (!best) missing.push(product);
    else byStore.get(best.store.storeId)?.push({ ...product, price: best.price, regularPrice: best.regularPrice });
  }
  const shared = stores.map((store) => {
    const items = (byStore.get(store.storeId) ?? []).sort((a, b) => a.name.localeCompare(b.name));
    return {
      ...store,
      items,
      subtotal: Math.round(items.reduce((t, i) => t + (i.price ?? 0) * (i.quantity ?? 1), 0) * 100) / 100,
    };
  });
  return { stores: shared, missing, total: Math.round(shared.reduce((t, s) => t + s.subtotal, 0) * 100) / 100 };
};

// the visitor's store kept (everything it has is bought there) and one
// more store for what it lacks; with `moveCheaper`, what the added store
// sells for less goes there too (strictly less: a tie stays put)
export const keepAndAdd = (
  kept: IShopPlanStore,
  added: IShopPlanStore,
  products: IShopPlanItem[],
  moveCheaper = false,
): { stores: IShopPlanStore[]; missing: IShopPlanItem[]; total: number } => {
  const keptItems: IShopPlanItem[] = [];
  const addedItems: IShopPlanItem[] = [];
  const missing: IShopPlanItem[] = [];
  for (const product of products) {
    const atKept = kept.offers.find((o) => o.goldProductId === product.goldProductId);
    const atAdded = added.offers.find((o) => o.goldProductId === product.goldProductId);
    const toAdded = atAdded && (!atKept || (moveCheaper && atAdded.price < atKept.price));
    const offer = toAdded ? atAdded : atKept;
    if (!offer) missing.push(product);
    else (toAdded ? addedItems : keptItems).push({ ...product, price: offer.price, regularPrice: offer.regularPrice });
  }
  const withItems = (store: IShopPlanStore, items: IShopPlanItem[]) => ({
    ...store,
    items: items.sort((x, y) => x.name.localeCompare(y.name)),
    subtotal: Math.round(items.reduce((t, i) => t + (i.price ?? 0) * (i.quantity ?? 1), 0) * 100) / 100,
  });
  const stores = [withItems(kept, keptItems), withItems(added, addedItems)];
  return { stores, missing, total: Math.round(stores.reduce((t, x) => t + x.subtotal, 0) * 100) / 100 };
};

// the store to add to `kept`: of the other chains' stores, the one that
// has the most of what `kept` lacks, then the cheapest for those, then the
// nearest
export const bestAddition = (
  kept: IShopPlanStore,
  candidates: IShopPlanStore[],
  products: IShopPlanItem[],
): { store: IShopPlanStore; more: number; trip: ReturnType<typeof keepAndAdd> } | undefined => {
  const lacking = products.filter((p) => !kept.offers.some((o) => o.goldProductId === p.goldProductId)).length;
  if (lacking === 0) return undefined;
  let best: { store: IShopPlanStore; more: number; trip: ReturnType<typeof keepAndAdd> } | undefined;
  for (const store of candidates) {
    if (store.chain.id === kept.chain.id) continue;
    const trip = keepAndAdd(kept, store, products);
    const more = lacking - trip.missing.length;
    if (more === 0) continue;
    const better =
      !best ||
      more > best.more ||
      (more === best.more && trip.total < best.trip.total) ||
      (more === best.more && trip.total === best.trip.total && (store.distanceKm ?? Infinity) < (best.store.distanceKm ?? Infinity));
    if (better) best = { store, more, trip };
  }
  return best;
};

// a bigger split from the API worth offering beside the kept store (and
// its addition): as much found, more stores, and it saves at least
// SPLIT_MIN_SHARE and SPLIT_MIN_DENARS against that trip
export const savingSplit = (
  plans: IShopPlan[],
  base: { stores: unknown[]; missing: unknown[]; total: number },
): { plan: IShopPlan; saved: number } | undefined => {
  let best: { plan: IShopPlan; saved: number } | undefined;
  for (const plan of plans) {
    if (plan.stores.length <= base.stores.length || plan.missing.length > base.missing.length) continue;
    const saved = Math.round((base.total - plan.total) * 100) / 100;
    if (saved < SPLIT_MIN_DENARS || saved < base.total * SPLIT_MIN_SHARE) continue;
    if (!best || saved > best.saved) best = { plan, saved };
  }
  return best;
};

// another store against the one-store answer: how many list products it
// has, and what the ones both stores have cost there more (or less)
export const compareStore = (
  other: IShopPlanStore,
  chosen: IShopPlanStore,
  products: IShopPlanItem[],
): { found: number; shared: number; diff: number } => {
  const qty = new Map(products.map((p) => [p.goldProductId, p.quantity ?? 1]));
  const chosenPrice = new Map(chosen.offers.map((o) => [o.goldProductId, o.price]));
  let shared = 0;
  let diff = 0;
  for (const offer of other.offers) {
    const here = chosenPrice.get(offer.goldProductId);
    if (here === undefined) continue;
    shared += 1;
    diff += (offer.price - here) * (qty.get(offer.goldProductId) ?? 1);
  }
  return { found: other.offers.length, shared, diff: Math.round(diff * 100) / 100 };
};
