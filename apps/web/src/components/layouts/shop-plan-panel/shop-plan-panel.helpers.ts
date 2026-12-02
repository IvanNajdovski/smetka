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

export interface ISplitOption {
  plan: IShopPlan;
  /** products it finds that one store doesn't */
  more: number;
  /** denars saved against the option before it (one store, or `finds`) */
  saved: number;
}

// what to offer next to the one-store answer, each with the fewest stores:
// `finds`, the smallest split that finds the most products one store lacks;
// `saves`, a bigger split with as much found that saves at least
// SPLIT_MIN_SHARE and SPLIT_MIN_DENARS against `finds` (or one store)
export const splitOptions = (plans: IShopPlan[]): { finds?: ISplitOption; saves?: ISplitOption } => {
  const one = plans[0];
  if (!one || one.stores.length === 0) return {};
  const splits = plans.slice(1).filter((p) => p.stores.length >= 2).sort((a, b) => a.stores.length - b.stores.length);
  let finds: ISplitOption | undefined;
  for (const plan of splits) {
    const more = one.missing.length - plan.missing.length;
    if (more > (finds?.more ?? 0)) finds = { plan, more, saved: Math.round((one.total - plan.total) * 100) / 100 };
  }
  const base = finds?.plan ?? one;
  let saves: ISplitOption | undefined;
  for (const plan of splits) {
    if (plan.stores.length <= base.stores.length || plan.missing.length > base.missing.length) continue;
    const saved = Math.round((base.total - plan.total) * 100) / 100;
    if (saved < SPLIT_MIN_DENARS || saved < base.total * SPLIT_MIN_SHARE) continue;
    if (!saves || saved > saves.saved) saves = { plan, more: one.missing.length - plan.missing.length, saved };
  }
  return { finds, saves };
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
