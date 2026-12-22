import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import type { IShopSession } from '@/hooks/use-shop-session/use-shop-session.types';

export interface IShopTripStepProps {
  session: IShopSession;
  shop: TShopPlanState;
  /** today's lowest price, for products the trip doesn't price */
  priceOf: (id: string) => number | undefined;
  isPriceLoading: boolean;
  /** the trip was finished: back to the first step */
  onFinished: () => void;
  /** signed in: end the trip without ticking anything on the lists */
  onCancel: () => void;
  /** signed in: name the products and keep them as a list */
  onSaveAsList?: () => void;
}
