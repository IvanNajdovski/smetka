import type { TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';

export interface IListButtonProps {
  product: TShoppingListProduct;
  /** `icon`: a square + / ✓ for rows; `full`: a labelled button (product page) */
  variant?: 'icon' | 'full';
}
