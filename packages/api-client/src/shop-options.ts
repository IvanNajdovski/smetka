import { ShopPreferenceEnum } from '@smetka/shared-types';
import type { IShopPlan, IShopPlanItem, IShopPlanResult, IShopPlanStore, IShopPlanTrip } from '@smetka/shared-types';

import { openDayNote } from './open-day';

// a 2-3 store split is offered only when it saves both this share of the
// one-store total and this many denars (or finds products one store lacks)
const SPLIT_MIN_SHARE = 0.1;
const SPLIT_MIN_DENARS = 100;
// ...and becomes the answer on its own only when its whole trip adds at most
// this much travel to the one-store trip, both measured the same way
// (docs/shopping-flow.md, section 2; to validate with trip data)
export const SPLIT_MAX_EXTRA_KM = 2;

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

// a trip with the given chains' stops at their nearest store instead (the
// cards' "Closest store" switch), the products shared out again
export const atClosestStores = <T extends { stores: IShopPlanStore[] }>(
  trip: T,
  products: IShopPlanItem[],
  chainIds: readonly string[],
) => {
  if (!trip.stores.some((s) => s.closest && chainIds.includes(s.chain.id))) return trip;
  const stores = trip.stores.map((s) => (s.closest && chainIds.includes(s.chain.id) ? s.closest : s));
  // two stops of one chain can share their nearest store
  const seen = new Set<string>();
  return { ...trip, ...shareOut(stores.filter((s) => !seen.has(s.storeId) && seen.add(s.storeId)), products) };
};

// Each tab keeps its chain's prices for shared items. Extra stops only
// contribute items sold by that chain alone among the available options.
export const chainPlans = (stores: IShopPlanStore[], products: IShopPlanItem[]) => {
  const owner = new Map<string, string | null>();
  for (const store of stores) {
    for (const { goldProductId: id } of store.offers) {
      if (!owner.has(id)) owner.set(id, store.chain.id);
      else if (owner.get(id) !== store.chain.id) owner.set(id, null);
    }
  }
  const extras = stores
    .map((store) => ({
      ...store,
      closest: undefined,
      offers: store.offers.filter((offer) => owner.get(offer.goldProductId) === store.chain.id),
    }))
    .filter((store) => store.offers.length)
    .sort((a, b) => b.offers.length - a.offers.length);
  const plans = new Map<string, IShopPlan>();
  for (const store of stores) {
    const stops = [store, ...extras.filter((extra) => extra.chain.id !== store.chain.id).slice(0, 2)];
    plans.set(store.storeId, { maxStores: stops.length, ...shareOut(stops, products) });
  }
  return plans;
};

// Compare the shared basket separately so an exclusive product doesn't
// make its chain the default single stop just because it carries more.
export const sharedBasketStore = (stores: IShopPlanStore[], products: IShopPlanItem[]) => {
  const counts = new Map<string, number>();
  for (const store of stores) {
    for (const { goldProductId: id } of store.offers) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const shared = products.filter((item) => (counts.get(item.goldProductId) ?? 0) > 1);
  if (!shared.length || !products.some((item) => counts.get(item.goldProductId) === 1)) return undefined;

  let best: IShopPlanStore | undefined;
  let lowest = Infinity;
  for (const store of stores) {
    const prices = new Map(store.offers.map((offer) => [offer.goldProductId, offer.price]));
    const total = shared.reduce(
      (sum, item) => sum + (prices.get(item.goldProductId) ?? Infinity) * (item.quantity ?? 1),
      0,
    );
    if (total < lowest) {
      best = store;
      lowest = total;
    }
  }
  return best;
};

// Cheapest basket: any split within the travel limit that finds more, or
// the same products for less, however little (docs/shopping-flow.md, section 3)
const cheapestSplit = (
  plans: IShopPlan[],
  base: IShopPlan,
  baseTrip: IShopPlanTrip | undefined,
): { plan: IShopPlan; saved?: number } | undefined => {
  const missing = new Set(base.missing.map((item) => item.goldProductId));
  const [best] = plans
    .filter((plan) => plan.stores.length > base.stores.length && plan.missing.length <= base.missing.length)
    .filter((plan) => plan.missing.length < base.missing.length || plan.total < base.total)
    // the same products: never a saving across different baskets
    .filter((plan) => plan.missing.length < base.missing.length || plan.missing.every((i) => missing.has(i.goldProductId)))
    .filter((plan) => {
      const travel = extraTravel(plan, baseTrip);
      return travel !== undefined && travel.km <= SPLIT_MAX_EXTRA_KM;
    })
    .sort((a, b) => a.missing.length - b.missing.length || a.total - b.total || a.stores.length - b.stores.length);
  if (!best) return undefined;
  return best.missing.length < base.missing.length
    ? { plan: best }
    : { plan: best, saved: Math.round((base.total - best.total) * 100) / 100 };
};

// Closest market: the nearest store among those listing the most of the
// list; with no distances, the cheapest of them (`distanceUnknown`)
const closestStore = (stores: IShopPlanStore[], products: IShopPlanItem[]) => {
  const wanted = new Set(products.map((p) => p.goldProductId));
  const count = (s: IShopPlanStore) => s.offers.filter((o) => wanted.has(o.goldProductId)).length;
  const most = Math.max(0, ...stores.map(count));
  const top = stores.filter((s) => count(s) === most);
  const measured = top.filter((s) => s.trip);
  if (measured.length > 0) {
    const [near] = measured.sort((a, b) => (a.trip as IShopPlanTrip).km - (b.trip as IShopPlanTrip).km);
    return { store: near, distanceUnknown: false };
  }
  const [cheap] = top
    .map((s) => ({ s, total: shareOut([s], products).total }))
    .sort((a, b) => a.total - b.total);
  return cheap ? { store: cheap.s, distanceUnknown: true } : undefined;
};

// Prefer a more complete basket, then the lower total, then fewer stops.
export const bestSplit = (plans: IShopPlan[], base: IShopPlan): { plan: IShopPlan; saved?: number } | undefined => {
  const [best] = plans
    .filter((plan) => plan.stores.length > base.stores.length && plan.missing.length <= base.missing.length)
    .sort((a, b) => a.missing.length - b.missing.length || a.total - b.total || a.stores.length - b.stores.length);
  if (!best) return undefined;
  if (best.missing.length < base.missing.length) return { plan: best };

  const missing = new Set(base.missing.map((item) => item.goldProductId));
  if (best.missing.some((item) => !missing.has(item.goldProductId))) return undefined;
  const saved = Math.round((base.total - best.total) * 100) / 100;
  if (saved < SPLIT_MIN_DENARS || saved < base.total * SPLIT_MIN_SHARE) return undefined;
  return { plan: best, saved };
};

// Compare only products included in both displayed trips.
export const compareTrips = (other: IShopPlan, chosen: IShopPlan) => {
  const prices = new Map(
    chosen.stores.flatMap((s) => s.items.map((item) => [item.goldProductId, item.price] as const)),
  );
  const items = other.stores.flatMap((s) => s.items);
  let shared = 0;
  let diff = 0;
  for (const item of items) {
    const here = prices.get(item.goldProductId);
    if (here === undefined || item.price === undefined) continue;
    shared += 1;
    diff += (item.price - here) * (item.quantity ?? 1);
  }
  return { found: items.length, shared, diff: Math.round(diff * 100) / 100 };
};

/** a split's extra travel against one store, when both trips were measured the same way */
export const extraTravel = (split: IShopPlan | undefined, single: IShopPlanTrip | undefined) => {
  const trip = split?.trip;
  if (!trip || !single || trip.method !== single.method) return undefined;
  return { km: Math.round((trip.km - single.km) * 10) / 10, method: trip.method };
};

/** the one line under the answer (docs/shopping-flow.md, section 2) */
export interface IShopAlternative {
  /** save: the same products for less; more: finds products the answer lacks; single: back to one store */
  kind: 'save' | 'more' | 'single';
  plan: IShopPlan;
  /** denars saved on the same products (save) */
  saved?: number;
  /** the products the split adds (more) */
  adds?: IShopPlanItem[];
  /** the alternative's extra travel against the answer (negative: shorter); none when unknown */
  extraKm?: number;
  method?: IShopPlanTrip['method'];
}

/** by its own hours it has already closed for the day; false when unknown */
export const isShutForToday = (store: IShopPlanStore, now: Date) => openDayNote(store.openDay, now)?.key === 'closedAt';
const hasShutStop = (plan: IShopPlan | undefined, now: Date) => !!plan?.stores.some((s) => isShutForToday(s, now));

// Late in the day: the store surely still open that finds the most, then the
// cheapest. One finding under half of what the shut store does isn't a
// replacement, and a store with unknown hours never is: it's likely shut too.
const stillOpenStore = (stores: IShopPlanStore[], products: IShopPlanItem[], shut: IShopPlanStore, now: Date) => {
  const wanted = new Set(products.map((p) => p.goldProductId));
  const count = (s: IShopPlanStore) => s.offers.filter((o) => wanted.has(o.goldProductId)).length;
  return stores
    .filter((s) => openDayNote(s.openDay, now)?.key === 'openUntil' && count(s) * 2 >= count(shut))
    .map((s) => ({ s, found: count(s), total: shareOut([s], products).total }))
    .sort((a, b) => b.found - a.found || a.total - b.total)[0]?.s;
};

/**
 * One representative branch per chain, plus the worthwhile split (more
 * products, or 10% and 100 den on the same ones). Balanced: the split is the
 * answer only when its trip adds at most SPLIT_MAX_EXTRA_KM; otherwise the
 * one store is, and the split is the line under it (`alternative`). With no
 * measured trips (a town, no pin) a split is never chosen on its own.
 * Cheapest basket: any split within the travel limit that saves anything
 * (or finds more). Closest market: the nearest store among those with the
 * most products (`primary`), never a split.
 * After closing time a store known to be shut gives way to one known to be
 * open (`insteadOf`), and a split with a shut stop isn't suggested; not when
 * the shopper asked for closed stores too (planning for another day).
 */
export const shopOptions = (
  result: IShopPlanResult | undefined,
  preference: ShopPreferenceEnum = ShopPreferenceEnum.Balanced,
  now: Date = new Date(),
) => {
  const products = result?.products ?? [];
  const cheapest = result?.plans[0]?.stores[0];
  const others = (result?.others ?? []).filter((s) => s.offers.length > 0 && s.chain.id !== cheapest?.chain.id);
  const stores = cheapest ? [cheapest, ...others] : [];
  const options = chainPlans(stores, products);
  const closest = preference === ShopPreferenceEnum.Closest ? closestStore(stores, products) : undefined;
  const usual = closest?.store ?? sharedBasketStore(stores, products) ?? cheapest;
  const oneStore = (store: IShopPlanStore | undefined): IShopPlan | undefined =>
    store && store !== cheapest ? { maxStores: 1, ...shareOut([store], products) } : result?.plans[0];
  const usualSingle = oneStore(usual);
  const usualTrip = usual === cheapest ? (result?.plans[0]?.trip ?? cheapest?.trip) : usual?.trip;
  const mix =
    !result || !usualSingle
      ? undefined
      : preference === ShopPreferenceEnum.Cheapest
        ? (cheapestSplit(result.plans, usualSingle, usualTrip) ?? bestSplit(result.plans, usualSingle))
        : bestSplit(result.plans, usualSingle);
  const addsProducts = !!(mix && usualSingle && mix.plan.missing.length < usualSingle.missing.length);
  const travel = extraTravel(mix?.plan, usualTrip);
  const isForToday = result?.closedStores?.mode !== 'shown';
  const open =
    isForToday && usual && isShutForToday(usual, now) ? stillOpenStore(stores, products, usual, now) : undefined;
  const primary = open ?? usual;
  const single = open ? oneStore(open) : usualSingle;
  // a split with a shut stop isn't suggested; when its one store is shut too
  // and nothing replaces it, the usual answer stays, marked closed
  const isMixShut =
    !!open || (isForToday && hasShutStop(mix?.plan, now) && !!usual && !isShutForToday(usual, now));
  const mixRecommended =
    preference !== ShopPreferenceEnum.Closest && !!(mix && !isMixShut && travel && travel.km <= SPLIT_MAX_EXTRA_KM);
  const recommended = mixRecommended ? mix?.plan : single;
  let alternative: IShopAlternative | undefined;
  if (mix && single && mixRecommended) {
    alternative = { kind: 'single', plan: single, extraKm: travel && -travel.km, method: travel?.method };
  } else if (mix && single && !isMixShut) {
    const have = new Set(single.stores.flatMap((st) => st.items.map((i) => i.goldProductId)));
    alternative = {
      kind: addsProducts ? 'more' : 'save',
      plan: mix.plan,
      saved: addsProducts ? undefined : mix.saved,
      adds: addsProducts
        ? mix.plan.stores.flatMap((st) => st.items).filter((i) => !have.has(i.goldProductId))
        : undefined,
      extraKm: travel?.km,
      method: travel?.method,
    };
  }
  return {
    cheapest,
    others,
    stores,
    options,
    primary,
    /** the closed store the answer would have been, when `primary` replaces it */
    insteadOf: open && usual,
    /** the store the split was compared with (`primary`, but whatever the hour) */
    mixStore: usual,
    single,
    mix,
    addsProducts,
    mixRecommended,
    recommended,
    alternative,
    /** Closest market with no distances to compare: the cheapest of the fullest stores, say so */
    distanceUnknown: closest?.distanceUnknown ?? false,
  };
};

/** why the suggested trip is the one (docs/shopping-flow.md, section 2):
 *  - preferred: one of the shopper's chains
 *  - split: two or more stops, worth it (`saved` den on the same products,
 *    or `adds` products one store lacks); `extraKm` against one store,
 *    negative when the split's trip is shorter, none when unknown
 *  - closest: Closest market's pick (with distances known; without, the
 *    pick is the cheapest of the fullest stores: fullest/complete)
 *  - openNow: it's still open, the usual pick (`shut`) has closed for today
 *  - complete: one store with everything, the cheapest such
 *  - fullest: one store, the cheapest of those with the most products */
export interface IShopReason {
  kind: 'preferred' | 'split' | 'closest' | 'openNow' | 'complete' | 'fullest';
  /** openNow: the closed store's chain */
  shut?: string;
  saved?: number;
  adds?: number;
  extraKm?: number;
}

export const shopReason = (
  result: IShopPlanResult | undefined,
  preference: ShopPreferenceEnum = ShopPreferenceEnum.Balanced,
  preferredChainIds: readonly string[] = [],
  now: Date = new Date(),
): IShopReason | undefined => {
  const { stores, mix, single, mixRecommended, addsProducts, alternative, recommended, distanceUnknown, insteadOf } =
    shopOptions(result, preference, now);
  if (!recommended) return undefined;
  if (stores.some((s) => preferredChainIds.includes(s.chain.id))) return { kind: 'preferred' };
  if (insteadOf) return { kind: 'openNow', shut: insteadOf.chain.name };
  if (mixRecommended && mix && single) {
    // when the split is the answer, the line under it is the one store, its
    // travel negated: negate it back, keeping the sign (a split can be shorter)
    const extraKm = alternative?.extraKm === undefined ? undefined : -alternative.extraKm || 0;
    return addsProducts
      ? { kind: 'split', adds: single.missing.length - mix.plan.missing.length, extraKm }
      : { kind: 'split', saved: mix.saved, extraKm };
  }
  if (preference === ShopPreferenceEnum.Closest && !distanceUnknown) return { kind: 'closest' };
  return { kind: recommended.missing.length === 0 ? 'complete' : 'fullest' };
};
