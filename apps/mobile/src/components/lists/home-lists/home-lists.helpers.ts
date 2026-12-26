import { extraTravel, isShutForToday, shopOptions } from '@smetka/api-client';
import type { IShopPlan, IShopPlanResult, ShopPreferenceEnum } from '@smetka/shared-types';

/** another market must save at least this much more to be worth the stop */
const MIN_EXTRA_SAVING = 50;

export interface IBestMarkets {
  plan: IShopPlan;
  /** denars less than the one market, for the same products */
  saved?: number;
  /** products the one market doesn't have */
  adds?: number;
  /** the whole trip's extra travel, when both were measured the same way */
  extraKm?: number;
}

const missingIds = (plan: IShopPlan) => new Set(plan.missing.map((i) => i.goldProductId));

/** more products than the other trip, or the same ones for enough less. Each trip's
 *  missing products must be missing from the other one too: totals of
 *  different baskets say nothing about saving. */
const isBetter = (plan: IShopPlan, than: IShopPlan) => {
  const lacks = missingIds(than);
  if (!plan.missing.every((i) => lacks.has(i.goldProductId))) return false;
  return plan.missing.length < than.missing.length || Math.round(than.total - plan.total) >= MIN_EXTRA_SAVING;
};

/** the one trip Home shows for a list: one market (Shopping's one-store
 *  trip), or two or three when each further one is worth it */
export const bestMarkets = (
  result: IShopPlanResult | undefined,
  preference?: ShopPreferenceEnum,
): IBestMarkets | undefined => {
  const { single, primary, cheapest } = shopOptions(result, preference);
  if (!result || !single?.stores.some((s) => s.items.length > 0)) return undefined;
  // late in the day: no market already shut beside one that isn't
  const now = new Date();
  const isShut = (p: IShopPlan) => p.stores.some((s) => isShutForToday(s, now));
  const isForToday = result.closedStores?.mode !== 'shown';
  let best: IShopPlan = single;
  for (const markets of [2, 3]) {
    const plan = result.plans.find((p) => p.maxStores === markets && p.stores.length === markets);
    if (!plan || (isForToday && isShut(plan) && !isShut(single))) continue;
    if (isBetter(plan, best)) best = plan;
  }
  if (best === single) return { plan: single };
  const trip = primary === cheapest ? (result.plans[0]?.trip ?? cheapest?.trip) : primary?.trip;
  const adds = single.missing.length - best.missing.length;
  return {
    plan: best,
    ...(adds > 0 ? { adds } : { saved: Math.round((single.total - best.total) * 100) / 100 }),
    extraKm: extraTravel(best, trip)?.km,
  };
};
