export interface IShopPlanPanelProps {
  /** the list's lines still to buy, with how many of each */
  items: { id: string; qty: number }[];
  /** what the shown trip can't buy, so the list can mark those lines; the
   *  store's chain when it is one stop. undefined while there's no plan */
  onMissingChange?: (missing: IShopMissing | undefined) => void;
}

export interface IShopMissing {
  ids: string[];
  /** the one stop's chain; absent when the trip has several stops */
  storeName?: string;
}

import type { SHOP_MAX_KM_OPTIONS } from './shop-plan-panel.constants';

export type TShopMaxKm = (typeof SHOP_MAX_KM_OPTIONS)[number];

export type TShopLocation =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'found'; lat: number; lng: number }
  | { status: 'unavailable' };
