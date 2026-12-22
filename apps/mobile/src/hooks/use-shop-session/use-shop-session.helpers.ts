import { SHOPPING_LIST_MAX_QTY } from '@/context/shopping-list/ShoppingList.context.constants';
import { parseStoredItems } from '@/context/shopping-list/ShoppingList.context.helpers';

import type { IShopDraft } from './use-shop-session.types';

const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string');

/** a quantity kept within the list's limits (1-99, whole) */
export const clampQty = (qty: number) => Math.min(Math.max(1, Math.round(qty)), SHOPPING_LIST_MAX_QTY);

/** a stored draft, or undefined when there is none or it's unreadable */
export const parseShopDraft = (raw: unknown): IShopDraft | undefined => {
  if (!raw || typeof raw !== 'object') return undefined;
  const value = raw as Partial<IShopDraft>;
  const qty = Object.fromEntries(
    Object.entries(value.qty && typeof value.qty === 'object' ? value.qty : {}).filter(
      ([, n]) => Number.isInteger(n) && n >= 1 && n <= SHOPPING_LIST_MAX_QTY,
    ),
  );
  return {
    listIds: isIdList(value.listIds) ? value.listIds : [],
    excluded: isIdList(value.excluded) ? value.excluded : [],
    extras: parseStoredItems(value.extras),
    qty,
    budget: Number.isInteger(value.budget) && (value.budget as number) > 0 ? (value.budget as number) : null,
  };
};
