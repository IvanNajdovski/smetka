import type { TShopTrip } from '@/hooks/use-shop-plan/use-shop-plan.helpers';
import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import type { IShopSession } from '@/hooks/use-shop-session/use-shop-session.types';

export interface IShopWhereStepProps {
  session: IShopSession;
  shop: TShopPlanState;
  preferredChainIds: readonly string[];
  /** the trip picked here, for the Shopping step */
  onPlan: (plan: TShopTrip) => void;
  onBack: () => void;
  onStart: () => void;
  startLabel: string;
  isStartDisabled: boolean;
}
