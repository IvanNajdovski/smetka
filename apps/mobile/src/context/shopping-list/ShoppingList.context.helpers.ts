import { clampQty } from '@smetka/api-client';

import { SHOPPING_LIST_DEFAULT_NAMES, SHOPPING_LIST_MAX_ITEMS } from './ShoppingList.context.constants';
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
  if (qty <= 0) return removeItem(items, id);
  const clamped = clampQty(qty);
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

/** edits not yet on the server, kept on the phone per list: the lines and
 *  the list's server `updatedAt` they were made on */
export type TUnsavedLists = Record<string, { items: IShoppingListItem[]; base: string }>;

/** `stored` after the account's own write of a list was answered too late
 *  (signed out meanwhile): an edit made on top of that write now stands on
 *  its version, one that is that write is done. An edit another device made
 *  later has a newer version still, so it wins as before. */
export const acknowledgeUnsaved = (
  stored: unknown,
  row: { id: string; updatedAt: string },
  sent?: IShoppingListItem[],
): TUnsavedLists => {
  const edits = { ...(stored && typeof stored === 'object' ? (stored as TUnsavedLists) : {}) };
  const edit = edits[row.id];
  if (!edit || edit.base >= row.updatedAt) return edits;
  if (sent && JSON.stringify(sent) === JSON.stringify(edit.items)) delete edits[row.id];
  else edits[row.id] = { ...edit, base: row.updatedAt };
  return edits;
};

/** the account's lists with the phone's unsaved edits put back, only where
 *  the list hasn't changed on the server since (else the server wins: the
 *  website or another phone edited it meanwhile) */
export const restoreUnsaved = <T extends { id: string; updatedAt: string; items: IShoppingListItem[] }>(
  lists: T[],
  stored: unknown,
): { lists: T[]; restored: Map<string, IShoppingListItem[]> } => {
  const restored = new Map<string, IShoppingListItem[]>();
  if (!stored || typeof stored !== 'object') return { lists, restored };
  const edits = stored as Partial<TUnsavedLists>;
  const next = lists.map((list) => {
    const edit = edits[list.id];
    if (!edit || edit.base !== list.updatedAt) return list;
    const items = parseStoredItems(edit.items);
    restored.set(list.id, items);
    return { ...list, items };
  });
  return { lists: next, restored };
};
