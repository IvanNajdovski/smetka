import type { TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';

export interface IShopProductSearchProps {
  /** closes the search (the added products are on the list) */
  onDone: () => void;
  /** a department picked from the start */
  initialDepartmentId?: string;
  /** /shop: whether a product is on the trip, and a +/✓ button to change it
   *  (in place of the product menu) */
  has?: (id: string) => boolean;
  onToggle?: (product: TShoppingListProduct) => void;
  /** the heading, when not "Add products to your list" */
  title?: string;
}
