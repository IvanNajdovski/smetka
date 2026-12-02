export interface IShopPlanPanelProps {
  /** the list's lines still to buy, with how many of each */
  items: { id: string; qty: number }[];
}

import type { SHOP_MAX_KM_OPTIONS } from './shop-plan-panel.constants';

export type TShopMaxKm = (typeof SHOP_MAX_KM_OPTIONS)[number];

export type TShopLocation =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'found'; lat: number; lng: number }
  | { status: 'unavailable' };
