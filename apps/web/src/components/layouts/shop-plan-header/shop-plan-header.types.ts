import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';

export interface IShopPlanHeaderProps {
  /** the list's "Where to buy" (useShopPlan) */
  shop: TShopPlanState;
  /** false inside the list's "Where to buy" tab, which already names it */
  showTitle?: boolean;
}
