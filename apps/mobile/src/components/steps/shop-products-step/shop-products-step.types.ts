import type { IShopChoice } from '@/hooks/use-shop-plan/use-shop-plan.helpers';
import type { TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';
import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import type { IShopSession } from '@/hooks/use-shop-session/use-shop-session.types';

export interface IShopProductsStepProps {
  session: IShopSession;
  shop: TShopPlanState;
  /** today's lowest price of a product, undefined while loading */
  priceOf: (id: string) => number | undefined;
  /** prices loaded: a product without one isn't sold today */
  isPriced: boolean;
  /** a guest's favourites on the phone, offered in one tap */
  favourites: TShoppingListProduct[];
  onOptions: () => void;
  /** the suggestion card's other way to shop, picked */
  onPick: (choice: IShopChoice) => void;
  /** signed in: the products as a new list */
  onSaveAsList?: () => void;
}
