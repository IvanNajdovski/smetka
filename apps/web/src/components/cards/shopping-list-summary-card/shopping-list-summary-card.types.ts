import type { IShoppingListSummary } from '@/context/shopping-list/ShoppingList.context.types';

export interface IShoppingListSummaryCardProps {
  list: IShoppingListSummary;
  /** today's lowest price per product (the Lists page loads them once) */
  priceOf: Map<string, number | undefined>;
  isCurrent: boolean;
  /** asks first (the confirm dialog) */
  pricesReady: boolean;
  onDuplicate: () => void;
  onDelete: () => void;
}
