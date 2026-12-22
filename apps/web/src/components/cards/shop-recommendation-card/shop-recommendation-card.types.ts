import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';

export interface IShopRecommendationCardProps {
  shop: TShopPlanState;
  budget: number | null;
  /** to the shopping step (signed in: the trip is started first) */
  onStart: () => void;
  /** to the "Where to shop" step */
  onOptions: () => void;
  isStartDisabled?: boolean;
  /** "Start shopping", or "Continue shopping" once under way */
  startLabel: string;
}
