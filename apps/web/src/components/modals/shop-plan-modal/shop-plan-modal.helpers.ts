import type { IShopPlanItem, IShopPlanStore } from '@smetka/shared-types';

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
    return { ...store, items, subtotal: Math.round(items.reduce((t, i) => t + (i.price ?? 0), 0) * 100) / 100 };
  });
  return { stores: shared, missing, total: Math.round(shared.reduce((t, s) => t + s.subtotal, 0) * 100) / 100 };
};
