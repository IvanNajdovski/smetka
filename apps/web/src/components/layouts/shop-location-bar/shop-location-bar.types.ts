import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';

export interface IShopLocationBarProps {
  /** the list's "Where to buy" (useShopPlan) */
  shop: TShopPlanState;
  className?: string;
  /** /shop: the trip's budget, shown in the line and edited in the sheet */
  budget?: number | null;
  onBudget?: (value: number | null) => void;
}
