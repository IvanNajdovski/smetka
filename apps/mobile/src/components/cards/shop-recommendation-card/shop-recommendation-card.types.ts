import type { IShopChoice } from '@/hooks/use-shop-plan/use-shop-plan.helpers';
import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';

export interface IShopRecommendationCardProps {
  shop: TShopPlanState;
  budget: number | null;
  /** how many products the trip has */
  total: number;
  /** to "Where to shop" (Start shopping is the screen's action bar) */
  onOptions: () => void;
  /** the other way to shop, picked from its line (then "Where to shop" opens) */
  onPick: (choice: IShopChoice) => void;
}

export interface IBudgetNoteProps {
  total: number;
  budget: number | null;
  /** products the total leaves out: no price on this trip */
  unpriced: number;
}
