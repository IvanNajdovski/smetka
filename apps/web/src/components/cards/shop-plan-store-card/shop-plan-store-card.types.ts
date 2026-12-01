import type { IShopPlanStore } from '@smetka/shared-types';

export interface IShopPlanStoreCardProps {
  store: IShopPlanStore;
  /** 1-based, the order to visit in the plan */
  position: number;
  /** the products the plan is for, for "has 8 of your 10" */
  productCount: number;
  /** the plan's own store for this chain, which carries `closest` */
  planStore: IShopPlanStore;
  /** showing the chain's nearest store instead */
  isClosest: boolean;
  /** what switching changes, e.g. "27 ден more · 2 move to Vero" */
  closestNote?: string;
  onToggleClosest: () => void;
}
