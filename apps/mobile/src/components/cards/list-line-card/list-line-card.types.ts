import type { IShoppingListItem } from '@/context/shopping-list/ShoppingList.context.types';

export interface IListLineCardProps {
  item: IShoppingListItem;
  /** today's lowest price; undefined while loading */
  price?: number;
  /** loaded, and no chain prices it today */
  isUnpriced: boolean;
  /** the line's edits; default the open list's (Shopping passes its session's) */
  actions?: { setQty: (id: string, qty: number) => void; toggleChecked: (id: string) => void; remove: (id: string) => void };
  /** no tick (Shopping's first step: lines are ticked in the store) */
  isTickHidden?: boolean;
}
