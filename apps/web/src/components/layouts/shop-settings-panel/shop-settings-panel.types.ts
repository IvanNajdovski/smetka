import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import type { useShopChains } from '@/hooks/use-shop-chains/use-shop-chains.hook';

export interface IShopSettingsPanelProps {
  shop: TShopPlanState;
  chains: ReturnType<typeof useShopChains>;
  budget: number | null;
  onBudget: (value: number | null) => void;
  isOpen: boolean;
  onClose: () => void;
}

export interface IShopSettingsSummaryProps {
  shop: TShopPlanState;
  chains: ReturnType<typeof useShopChains>;
  budget: number | null;
  /** opens the settings panel */
  onOpen: () => void;
}
