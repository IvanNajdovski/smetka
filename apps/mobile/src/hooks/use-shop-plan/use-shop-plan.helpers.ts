import { shareOut, shopOptions } from '@smetka/api-client';
import type { QueryKey } from '@tanstack/react-query';
import type { IShopPlan, IShopPlanResult, ShopPreferenceEnum } from '@smetka/shared-types';

/** a trip as the steps show it: its stops, what they lack, its total */
export type TShopTrip = Pick<IShopPlan, 'stores' | 'missing' | 'total'>;

interface IPlanLine {
  id: string;
  qty?: number;
}

/** of the plans loaded before (query key and answer), the newest for these
 *  same lines, whatever the place or settings asked with */
export const lastPlanFor = (
  loaded: readonly (readonly [QueryKey, IShopPlanResult | undefined])[],
  lines: readonly IPlanLine[],
): IShopPlanResult | undefined => {
  const same = (items: readonly IPlanLine[] = []) =>
    items.map(({ id, qty }) => `${id}:${qty ?? 1}`).sort().join();
  const wanted = same(lines);
  return loaded.findLast(([key, plan]) => plan && same((key.at(-1) as { items?: IPlanLine[] } | undefined)?.items) === wanted)?.[1];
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
}

/** the trip a picked option gives on this answer (ShopPlanResult's rules);
 *  undefined when the store isn't in it any more */
export const planForChoice = (
  result: IShopPlanResult,
  preference: ShopPreferenceEnum | undefined,
  choice: IShopChoice,
): TShopTrip | undefined => {
  const { mix, primary, stores, options, addsProducts } = shopOptions(result, preference);
  if (choice.id === 'mix') {
    if (!mix || !primary) return undefined;
    return choice.only && addsProducts ? shareOut([primary], result.products) : mix.plan;
  }
  const store = stores.find((s) => s.storeId === choice.id);
  const trip = store && options.get(store.storeId);
  if (!store || !trip) return undefined;
  return choice.only && trip.stores.length > 1 ? shareOut([store], result.products) : trip;
};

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
