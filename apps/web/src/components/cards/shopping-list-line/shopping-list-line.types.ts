import type { IShoppingListItem } from '@/context/shopping-list/ShoppingList.context.types';

export interface IShoppingListLineProps {
  item: IShoppingListItem;
  /** today's lowest price; undefined while loading or when no chain has it */
  price?: number;
  isPriceLoading: boolean;
}
