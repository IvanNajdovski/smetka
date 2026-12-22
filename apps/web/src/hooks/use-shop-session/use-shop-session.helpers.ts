import { LINE_QTY_MAX, LINE_QTY_MIN } from '@smetka/validation';

import { parseShoppingList } from '@/context/shopping-list/ShoppingList.context.helpers';

import type { IShopDraft } from './use-shop-session.types';

const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string');

/** a stored draft, or undefined when there is none or it's unreadable */
export const parseShopDraft = (raw: string | undefined): IShopDraft | undefined => {
  if (!raw) return undefined;
  try {
    const value = JSON.parse(raw) as Partial<IShopDraft>;
    const qty = Object.fromEntries(
      Object.entries(value.qty && typeof value.qty === 'object' ? value.qty : {}).filter(
        ([, n]) => typeof n === 'number' && n >= LINE_QTY_MIN && n <= LINE_QTY_MAX,
      ),
    );
    return {
      listIds: isIdList(value.listIds) ? value.listIds : [],
      excluded: isIdList(value.excluded) ? value.excluded : [],
      extras: parseShoppingList(JSON.stringify(value.extras ?? [])),
      qty,
      budget: Number.isInteger(value.budget) && (value.budget as number) > 0 ? (value.budget as number) : null,
    };
  } catch {
    return undefined;
  }
};
