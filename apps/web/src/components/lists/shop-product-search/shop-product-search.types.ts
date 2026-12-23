import type { TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';

export interface IShopProductSearchProps {
  /** closes the search (the added products are on the list) */
  onDone: () => void;
  /** a department picked from the start */
  initialDepartmentId?: string;
  /** /shop: whether a product is on the trip, and what its +/✓ button does
   *  (the open list when absent) */
  has?: (id: string) => boolean;
  onToggle?: (product: TShoppingListProduct) => void;
  /** the heading, when not "Add products to your list" */
  title?: string;
}
