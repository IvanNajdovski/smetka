import type { IShopPlanItem } from '@smetka/shared-types';

export interface IShopPlanMissingCardProps {
  /** the chosen products none of the trip's stores list */
  items: IShopPlanItem[];
  /** how many stores the trip has (the heading's wording) */
  storeCount: number;
}
