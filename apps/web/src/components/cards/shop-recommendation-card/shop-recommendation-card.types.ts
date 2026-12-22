import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';

export interface IShopRecommendationCardProps {
  shop: TShopPlanState;
  budget: number | null;
  /** to the "Where to shop" step */
  onOptions: () => void;
}
