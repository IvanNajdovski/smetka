import type { IShoppingListItem } from '@/context/shopping-list/ShoppingList.context.types';

export interface IShoppingListLineProps {
  item: IShoppingListItem;
  /** today's lowest price; undefined while loading or when no chain has it */
  price?: number;
  isPriceLoading: boolean;
  /** the "Where to buy" trip can't buy it: the one stop's chain, or '' when
   *  the trip has several stops; undefined when it can */
  missingAt?: string;
  /** mark a product no chain sells today (signed in only) */
  showUnavailable?: boolean;
}
