import type { IShopPlanStore } from '@smetka/shared-types';

export interface IPlanStopCardProps {
  store: IShopPlanStore;
  /** 1-based stop number, shown when the plan has more than one stop */
  stop?: number;
}
