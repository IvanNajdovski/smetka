import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import type { SHOP_MAX_KM_OPTIONS } from './shop-plan-panel.constants';

export interface IShopPlanPanelProps {
  /** the list's "Where to buy" (useShopPlan) */
  shop: TShopPlanState;
}

/** the picked tab's trip, as the list shows it */
export interface IShopTripSummary {
  /** the list products the trip can't buy */
  missingIds: string[];
  /** each product the trip buys, at the price of the store it's bought at */
  prices: Record<string, number>;
  total: number;
  /** the one stop's chain; absent when the trip has several stops */
  storeName?: string;
  /** every stop's chain, in trip order (logos on the list's total card) */
  chains: { name: string; logoUrl?: string; logoOnDark?: boolean }[];
}

export type TShopMaxKm = (typeof SHOP_MAX_KM_OPTIONS)[number];

export type TShopLocation =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'found'; lat: number; lng: number }
  | { status: 'unavailable' };
