import type { ILandingDepartmentRef } from '@smetka/shared-types';

import type { TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';
import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import type { IShopSession } from '@/hooks/use-shop-session/use-shop-session.types';

export interface IShopProductsStepProps {
  session: IShopSession;
  shop: TShopPlanState;
  /** today's lowest price of a product, undefined when none */
  priceOf: (id: string) => number | undefined;
  /** the list prices' products, which know each one's department */
  products?: readonly { goldProductId: string; department?: ILandingDepartmentRef }[];
  isPriceLoading: boolean;
  /** logged out: the browser's favourites, to add in one tap */
  favourites: TShoppingListProduct[];
  onStart: () => void;
  onOptions: () => void;
  startLabel: string;
  isStartDisabled?: boolean;
}
