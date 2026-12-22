import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';

export interface IShopRecommendationCardProps {
  shop: TShopPlanState;
  budget: number | null;
  /** how many products the trip has */
  total: number;
  /** to "Where to shop" (Start shopping is the screen's action bar) */
  onOptions: () => void;
}

export interface IBudgetNoteProps {
  total: number;
  budget: number | null;
}
