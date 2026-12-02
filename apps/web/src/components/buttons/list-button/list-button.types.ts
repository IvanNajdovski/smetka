import type { TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';

export interface IListButtonProps {
  /** the product as the list keeps it (name and photo for a line with no price today) */
  product: TShoppingListProduct;
  /** the name in the visitor's language, for the button's label */
  name: string;
  /** where it was tapped, for analytics */
  from: 'card' | 'product' | 'search' | 'receipt';
  /** `photo` (default): a round chip over a product photo; `plain`: bare, for list rows; `card`: plain below `sm`, photo from `sm` up (the product card) */
  tone?: 'photo' | 'plain' | 'card';
  className?: string;
}
