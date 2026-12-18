import type { TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';

export interface IProductActionsProps {
  from?: 'card' | 'product' | 'search' | 'receipt';
  /** Show status icons outside the card above its menu. */
  cardHeader?: boolean;
  goldProductId: string;
  name: string;
  /** Original catalog fields to retain when adding from a translated view. */
  details?: Partial<Omit<TShoppingListProduct, 'id'>>;
}
