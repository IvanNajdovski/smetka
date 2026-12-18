import type { TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';

export interface IProductActionsProps {
  goldProductId: string;
  name: string;
  inline?: boolean;
  /** Original catalog fields to retain when adding from a translated view. */
  details?: Partial<Omit<TShoppingListProduct, 'id'>>;
}
