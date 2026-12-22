import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';

export interface IShopLocationBarProps {
  shop: TShopPlanState;
  /** the trip's budget, shown in the line and edited in the sheet */
  budget: number | null;
  onBudget: (budget: number | null) => void;
}
