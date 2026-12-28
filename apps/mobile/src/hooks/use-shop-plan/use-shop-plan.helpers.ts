import { atClosestStores, localDay, shareOut, shopOptions } from '@smetka/api-client';
import type { TShopPlanInput } from '@smetka/validation';
import type { QueryKey } from '@tanstack/react-query';
import type { IShopPlan, IShopPlanResult, ShopPreferenceEnum } from '@smetka/shared-types';

/** a trip as the steps show it: its stops, what they lack, its total */
export type TShopTrip = Pick<IShopPlan, 'stores' | 'missing' | 'total'>;

/** a plan asked for in the last days: its query key ends with what was asked */
interface IAskedPlan {
  queryKey: QueryKey;
  state: { data?: unknown; dataUpdatedAt: number };
}

export interface IKeptPlan {
  result: IShopPlanResult;
  /** when it was answered (ms) */
  at: number;
}

/** the phone's position is never twice the same: this close is the same place */
const SAME_PLACE_KM = 1;
const PLAN_FRESH_MS = 10 * 60 * 1000;

const isSamePlace = (a: TShopPlanInput, b: TShopPlanInput) => {
  if (a.lat === undefined || a.lng === undefined || b.lat === undefined || b.lng === undefined)
    return a.town !== undefined && a.town === b.town;
  // a degree in North Macedonia: 111 km north, 83 km east
  return Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 83) <= SAME_PLACE_KM;
};

const linesOf = ({ items }: TShopPlanInput) => items.map(({ id, qty }) => `${id}:${qty}`).sort().join();
const chainsOf = ({ excludeChainIds = [] }: TShopPlanInput) => [...excludeChainIds].sort().join();

/** of the plans loaded before, the latest that still answers this: the same
 *  lines, place, distance and markets. One made in another town is no answer */
export const lastPlanFor = (asked: readonly IAskedPlan[], input: TShopPlanInput): IKeptPlan | undefined => {
  const [latest] = asked
    .filter(({ queryKey, state }) => {
      const was = queryKey.at(-1) as TShopPlanInput | undefined;
      return (
        state.data !== undefined &&
        Array.isArray(was?.items) &&
        linesOf(was) === linesOf(input) &&
        isSamePlace(was, input) &&
        was.maxKm === input.maxKm &&
        chainsOf(was) === chainsOf(input) &&
        !was.includeClosed === !input.includeClosed
      );
    })
    // the order in the cache says nothing: a restart turns it around
    .sort((x, y) => y.state.dataUpdatedAt - x.state.dataUpdatedAt);
  return latest && { result: latest.state.data as IShopPlanResult, at: latest.state.dataUpdatedAt };
};

/** the one answer (docs/shopping-flow.md, section 2), as the "Where to shop"
 *  step opens on it: a preferred chain's store with all it has, else the
 *  split when shopOptions' travel rule picks it, else one store */
export const recommendedPlan = (
  result: IShopPlanResult,
  preference: ShopPreferenceEnum | undefined,
  preferredChainIds: readonly string[],
): TShopTrip | undefined => {
  const { mix, primary, stores, options, mixRecommended } = shopOptions(result, preference);
  const preferred = stores.find((store) => preferredChainIds.includes(store.chain.id));
  if (!preferred && mixRecommended && mix) return mix.plan;
  const store = preferred ?? primary;
  if (!store) return undefined;
  const trip = options.get(store.storeId);
  return !trip || trip.stores.length > 1 ? shareOut([store], result.products) : trip;
};

/** a store picked on "Where to shop": a store's id or 'mix', and whether
 *  only that chain (a chain tab can add stops for what it lacks) */
export interface IShopChoice {
  id: string;
  only?: boolean;
  /** chains whose stop is moved to their nearest store (chain ids) */
  closest?: string[];
}

/** the trip a picked option gives on this answer (ShopPlanResult's rules);
 *  undefined when the store isn't in it any more */
export const planForChoice = (
  result: IShopPlanResult,
  preference: ShopPreferenceEnum | undefined,
  choice: IShopChoice,
): TShopTrip | undefined => {
  const trip = pickedTrip(result, preference, choice);
  return trip && atClosestStores(trip, result.products, choice.closest ?? []);
};

const pickedTrip = (
  result: IShopPlanResult,
  preference: ShopPreferenceEnum | undefined,
  choice: IShopChoice,
): TShopTrip | undefined => {
  const { mix, mixStore, stores, options, addsProducts } = shopOptions(result, preference);
  if (choice.id === 'mix') {
    if (!mix || !mixStore) return undefined;
    return choice.only && addsProducts ? shareOut([mixStore], result.products) : mix.plan;
  }
  const store = stores.find((s) => s.storeId === choice.id);
  const trip = store && options.get(store.storeId);
  if (!store || !trip) return undefined;
  return choice.only && trip.stores.length > 1 ? shareOut([store], result.products) : trip;
};

/** an open screen's plan is asked for again when the app comes back: always
 *  the next day (other stores are open), else after ten minutes, but not under
 *  a shopper with a trip under way, whose stores mustn't change in the store */
export const isPlanOld = (answeredAt: number, now: Date, isShopping: boolean): boolean =>
  localDay(new Date(answeredAt)) !== localDay(now) || (!isShopping && now.getTime() - answeredAt > PLAN_FRESH_MS);

/** the products by the trip's stops, in visiting order, and what no stop has
 *  last; with no trip yet, one group of everything (apps/web's groupByStop) */
export const groupByStop = <T extends { id: string; checked: boolean; addedAt: number }>(
  items: T[],
  plan: TShopTrip | undefined,
) => {
  const order = (list: T[]) => [...list].sort((a, b) => Number(a.checked) - Number(b.checked) || a.addedAt - b.addedAt);
  if (!plan || plan.stores.length === 0) return [{ key: 'all', store: undefined, items: order(items) }];
  const stopOf = new Map(plan.stores.flatMap((s) => s.items.map((i) => [i.goldProductId, s.storeId] as const)));
  const stops = plan.stores.map((store) => ({
    key: store.storeId,
    store,
    items: order(items.filter((i) => stopOf.get(i.id) === store.storeId)),
  }));
  const elsewhere = order(items.filter((i) => !stopOf.has(i.id)));
  return [
    ...stops.filter((s) => s.items.length > 0),
    ...(elsewhere.length ? [{ key: 'elsewhere', store: undefined, items: elsewhere }] : []),
  ];
};

/** what the ticked lines cost: at the trip's store where it has them, else
 *  the lowest price today (nothing known counts 0) */
export const basketSpent = (
  items: readonly { id: string; qty: number; checked: boolean }[],
  trip: TShopTrip | undefined,
  priceOf: (id: string) => number | undefined,
) => {
  const atStore = new Map(trip?.stores.flatMap((s) => s.items.map((i) => [i.goldProductId, i.price] as const)) ?? []);
  return items.filter((i) => i.checked).reduce((sum, i) => sum + (atStore.get(i.id) ?? priceOf(i.id) ?? 0) * i.qty, 0);
};
