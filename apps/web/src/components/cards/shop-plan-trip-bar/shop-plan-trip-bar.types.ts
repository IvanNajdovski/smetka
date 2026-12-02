import type { IShopPlanStore } from '@smetka/shared-types';

export interface IShopPlanTripBarProps {
  /** the trip's stops, in visiting order (the cards' numbers) */
  stores: IShopPlanStore[];
  /** how many products the list has (what no store has shows as a gap) */
  productCount: number;
}
