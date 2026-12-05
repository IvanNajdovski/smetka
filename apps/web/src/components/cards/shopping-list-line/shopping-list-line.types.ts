import type { IShoppingListItem } from '@/context/shopping-list/ShoppingList.context.types';

export interface IShoppingListLineProps {
  item: IShoppingListItem;
  /** the price at the store "Where to buy" picked, else today's lowest;
   *  undefined while loading or when no chain has it */
  price?: number;
  /** `price` is the picked store's (shown plain), not the lowest ("from") */
  isStorePrice?: boolean;
  isPriceLoading: boolean;
  /** the "Where to buy" trip can't buy it: the one stop's chain, or '' when
   *  the trip has several stops; undefined when it can */
  missingAt?: string;
  /** mark a product no chain sells today (signed in only) */
  showUnavailable?: boolean;
  /** a shared list someone else owns: no tick, no − qty +, the quantity as "× 2" */
  isReadOnly?: boolean;
}
