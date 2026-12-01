import type { IShopPlanStore } from '@smetka/shared-types';

export interface IShopRouteMapProps {
  /** the plan's stops in visiting order; only those with a pin are drawn */
  stores: IShopPlanStore[];
  /** where the user starts (the rounded location), when known */
  start?: { lat: number; lng: number };
  /** the car route's road path ([lng, lat]); without one, dashed straight lines */
  path?: [number, number][];
}
