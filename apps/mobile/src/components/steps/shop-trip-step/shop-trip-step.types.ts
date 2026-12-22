import type { TShopTrip } from '@/hooks/use-shop-plan/use-shop-plan.helpers';
import type { IShopSession } from '@/hooks/use-shop-session/use-shop-session.types';

export interface IShopTripStepProps {
  session: IShopSession;
  /** the trip picked on "Where to shop", else the one we'd suggest */
  trip?: TShopTrip;
  priceOf: (id: string) => number | undefined;
  isPriced: boolean;
  /** Finish was refused: offer "End the trip anyway" */
  isFinishFailed: boolean;
  /** signed in: end the trip without ticking anything on the lists */
  onCancel: () => void;
  onSaveAsList?: () => void;
}
