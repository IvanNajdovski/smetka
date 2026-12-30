import type { IStoreOpenDay } from '@smetka/shared-types';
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
  /** every stop, in trip order: its chain (logos on the list's card) and
   *  the products bought there (the list's per-store sections on a split trip) */
  chains: {
    storeId: string;
    name: string;
    /** the store's own name ("Веро 9"), for the section header */
    storeName: string;
    /** the day its prices are from, when the chain's list is old */
    listDate?: string;
    openDay?: IStoreOpenDay;
    logoUrl?: string;
    logoOnDark?: boolean;
    productIds: string[];
    subtotal: number;
  }[];
}

export type TShopMaxKm = (typeof SHOP_MAX_KM_OPTIONS)[number];

export type TShopLocation =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'found'; lat: number; lng: number; /** 'pin': placed on the map by the visitor */ source: 'browser' | 'pin' }
  | { status: 'unavailable'; /** the browser may not say, or doesn't know closely enough */ reason: 'denied' | 'notFound' };
