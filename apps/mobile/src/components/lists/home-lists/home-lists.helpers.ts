import { extraTravel, shopOptions } from '@smetka/api-client';
import type { IShopPlan, IShopPlanResult, ShopPreferenceEnum } from '@smetka/shared-types';

export interface IMarketsRow {
  plan: IShopPlan;
  /** denars less than the one market, for the same products */
  saved?: number;
  /** products the one market doesn't have */
  adds?: number;
  /** the whole trip's extra travel, when both were measured the same way */
  extraKm?: number;
}

const missingIds = (plan: IShopPlan) => new Set(plan.missing.map((i) => i.goldProductId));

/** more products than the other trip, or the same ones for less. Each trip's
 *  missing products must be missing from the other one too: totals of
 *  different baskets say nothing about saving. */
const isBetter = (plan: IShopPlan, than: IShopPlan) => {
  const lacks = missingIds(than);
  if (!plan.missing.every((i) => lacks.has(i.goldProductId))) return false;
  return plan.missing.length < than.missing.length || Math.round(than.total - plan.total) >= 1;
};

/** the list at one market (Shopping's one-store trip), then at two and at
 *  three, each only when it beats the row before it */
export const marketsRows = (result: IShopPlanResult | undefined, preference?: ShopPreferenceEnum): IMarketsRow[] => {
  const { single, primary, cheapest } = shopOptions(result, preference);
  if (!result || !single?.stores.some((s) => s.items.length > 0)) return [];
  const trip = primary === cheapest ? (result.plans[0]?.trip ?? cheapest?.trip) : primary?.trip;
  const rows: IMarketsRow[] = [{ plan: single }];
  for (const markets of [2, 3]) {
    const plan = result.plans.find((p) => p.maxStores === markets && p.stores.length === markets);
    if (!plan || !isBetter(plan, rows[rows.length - 1].plan)) continue;
    const adds = single.missing.length - plan.missing.length;
    rows.push({
      plan,
      ...(adds > 0 ? { adds } : { saved: Math.round((single.total - plan.total) * 100) / 100 }),
      extraKm: extraTravel(plan, trip)?.km,
    });
  }
  return rows;
};
