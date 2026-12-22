import type { IShopChoice } from '@/hooks/use-shop-plan/use-shop-plan.helpers';
import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import type { IShopSession } from '@/hooks/use-shop-session/use-shop-session.types';

export interface IShopWhereStepProps {
  session: IShopSession;
  shop: TShopPlanState;
  preferredChainIds: readonly string[];
  /** the store picked before (kept on the phone) */
  picked?: IShopChoice;
  /** a store picked here: the trip the Shopping step groups by */
  onPick: (choice: IShopChoice) => void;
  onBack: () => void;
  onStart: () => void;
  startLabel: string;
  isStartDisabled: boolean;
}
