import type { IShoppingListItem } from '@/context/shopping-list/ShoppingList.context.types';

export interface IListLineCardProps {
  item: IShoppingListItem;
  /** today's lowest price; undefined while loading */
  price?: number;
  /** loaded, and no chain prices it today */
  isUnpriced: boolean;
}
