import { SHOPPING_LIST_DEFAULT_NAMES, SHOPPING_LIST_MAX_ITEMS, SHOPPING_LIST_MAX_QTY } from './ShoppingList.context.constants';
import type { IShoppingListItem, TShoppingListProduct } from './ShoppingList.context.types';

// pure list edits (unit-tested); the provider only stores the result

export const addItem = (items: IShoppingListItem[], product: TShoppingListProduct, now: number): IShoppingListItem[] => {
  if (items.some((item) => item.id === product.id)) return items;
  const next = [...items, { ...product, qty: 1, checked: false, addedAt: now }];
  // over the limit, the oldest lines go first
  return next.slice(-SHOPPING_LIST_MAX_ITEMS);
};

export const removeItem = (items: IShoppingListItem[], id: string): IShoppingListItem[] =>
  items.filter((item) => item.id !== id);

export const setItemQty = (items: IShoppingListItem[], id: string, qty: number): IShoppingListItem[] => {
  if (qty < 1) return removeItem(items, id);
  const clamped = Math.min(Math.round(qty), SHOPPING_LIST_MAX_QTY);
  return items.map((item) => (item.id === id ? { ...item, qty: clamped } : item));
};

export const toggleItemChecked = (items: IShoppingListItem[], id: string): IShoppingListItem[] =>
  items.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item));

/** a stored list from an older or broken write: keep only well-formed lines */
export const parseStoredItems = (value: unknown): IShoppingListItem[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is IShoppingListItem =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as IShoppingListItem).id === 'string' &&
          typeof (item as IShoppingListItem).name === 'string' &&
          typeof (item as IShoppingListItem).qty === 'number',
      )
    : [];

/** a list's name for display (apps/web's localizeListName): an untouched
 *  default name ("Листа за купување 2") in the app's language, any name the
 *  user typed as it is */
export const localizeListName = (
  name: string,
  defaultName: string,
  numbered: (number: number) => string,
): string => {
  const trimmed = name.trim();
  for (const base of SHOPPING_LIST_DEFAULT_NAMES) {
    if (trimmed === base) return defaultName;
    const match = trimmed.startsWith(`${base} `) ? /^\d+$/.exec(trimmed.slice(base.length + 1)) : null;
    if (match) return numbered(Number(match[0]));
  }
  return name;
};
