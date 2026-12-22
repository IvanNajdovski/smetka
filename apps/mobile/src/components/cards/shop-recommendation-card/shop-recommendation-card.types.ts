import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';

export interface IShopRecommendationCardProps {
  shop: TShopPlanState;
  budget: number | null;
  /** how many products the trip has */
  total: number;
  onStart: () => void;
  onOptions: () => void;
  startLabel: string;
  isStartDisabled: boolean;
}

export interface IBudgetNoteProps {
  total: number;
  budget: number | null;
}
