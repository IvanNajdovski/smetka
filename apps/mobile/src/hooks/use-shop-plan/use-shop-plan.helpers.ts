import { shareOut, shopOptions } from '@smetka/api-client';
import type { IShopPlan, IShopPlanResult, ShopPreferenceEnum } from '@smetka/shared-types';

/** a trip as the steps show it: its stops, what they lack, its total */
export type TShopTrip = Pick<IShopPlan, 'stores' | 'missing' | 'total'>;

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
