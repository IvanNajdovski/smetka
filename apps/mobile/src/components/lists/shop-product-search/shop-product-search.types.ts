import type { TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';

export interface IShopProductSearchProps {
  /** on the trip (or list) already: the row shows ✓ */
  has: (id: string) => boolean;
  /** + adds, ✓ takes it off again */
  onToggle: (product: TShoppingListProduct) => void;
  onDone: () => void;
}
