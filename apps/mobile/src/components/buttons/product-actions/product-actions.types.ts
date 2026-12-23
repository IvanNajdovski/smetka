import type { ReactNode } from 'react';
import type { TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';

/** a + / ✓ beside the menu: the list's or the trip's "Add products" */
export interface IQuickAdd {
  isOn: boolean;
  /** what a press does, with the product's name */
  label: string;
  onToggle: () => void;
}

export interface IProductActionsProps {
  /** a + / ✓ button beside the menu, only in "Add products" (not drawn with
   *  `children`): the menu itself never changes a list */
  quickAdd?: IQuickAdd;
  /** Show status icons outside the card above its menu. */
  children?: ReactNode;
  /** Where those icons go: a strip above the card (tiles side by side keep
   *  it even when empty, to stay level), or its bottom right corner (rows). */
  marks?: 'above' | 'corner';
  goldProductId: string;
  name: string;
  /** Original catalog fields to retain when adding from a translated view. */
  details?: Partial<Omit<TShoppingListProduct, 'id'>>;
}
