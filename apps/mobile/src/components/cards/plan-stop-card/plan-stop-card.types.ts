import type { IShopPlanStore } from '@smetka/shared-types';

/** the stop's switch to its chain's nearest store */
export interface IStopClosest {
  isOn: boolean;
  /** the store the plan picked */
  usual: IShopPlanStore;
  /** the chain's nearest one */
  nearest: IShopPlanStore;
  /** what the nearest one adds to the trip's total (negative: it saves) */
  extra: number;
  onToggle: () => void;
}

export interface IPlanStopCardProps {
  store: IShopPlanStore;
  /** 1-based stop number, shown when the plan has more than one stop */
  stop?: number;
  /** none: this is already the chain's nearest store, or distances are unknown */
  closest?: IStopClosest;
}
