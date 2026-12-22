import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';

export interface IShopWhereStepProps {
  shop: TShopPlanState;
  budget: number | null;
  onStart: () => void;
  startLabel: string;
  isStartDisabled?: boolean;
}
