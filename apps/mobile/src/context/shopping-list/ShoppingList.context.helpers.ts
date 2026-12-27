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
 *  default name ("Листа за пазарување 2") in the app's language, any name the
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

/** what the server last said a list holds: its version and lines */
export interface IServerLines {
  updatedAt: string;
  items: IShoppingListItem[];
}

/** edits not yet on the server, kept on the phone per list: the lines, and
 *  the version and lines of the server's they were made on (`baseItems` is
 *  missing in ones an older app kept) */
export type TUnsavedLists = Record<
  string,
  { items: IShoppingListItem[]; base: string; baseItems?: IShoppingListItem[] }
>;

const isLineChanged = (a: IShoppingListItem, b: IShoppingListItem) => a.qty !== b.qty || a.checked !== b.checked;

/** the same products, amounts and ticks, whatever the order */
export const isSameLines = (a: IShoppingListItem[], b: IShoppingListItem[]): boolean => {
  const other = new Map(b.map((item) => [item.id, item]));
  return a.length === b.length && a.every((item) => other.has(item.id) && !isLineChanged(item, other.get(item.id)!));
};

/** Replays this phone's edit (`base` → `mine`) on a list that changed
 *  elsewhere meanwhile (apps/web's mergeEdit, which asks when both changed
 *  one amount or tick; here the phone's counts). A line one side took off
 *  and the other changed stays. */
export const mergeLines = (
  server: IShoppingListItem[],
  base: IShoppingListItem[],
  mine: IShoppingListItem[],
): IShoppingListItem[] => {
  const rows = new Map(server.map((item) => [item.id, item]));
  const before = new Map(base.map((item) => [item.id, item]));
  const local = new Map(mine.map((item) => [item.id, item]));
  for (const [id, old] of before) {
    const remote = rows.get(id);
    if (!local.has(id) && remote && !isLineChanged(remote, old)) rows.delete(id);
  }
  for (const [id, item] of local) {
    const old = before.get(id);
    const remote = rows.get(id);
    if (!remote) {
      if (!old || isLineChanged(item, old)) rows.set(id, item);
    } else {
      rows.set(id, {
        ...remote,
        qty: old && item.qty === old.qty ? remote.qty : item.qty,
        checked: old && item.checked === old.checked ? remote.checked : item.checked,
      });
    }
  }
  return [...rows.values()];
};

/** the account's lists with the phone's unsaved edits put back, merged into
 *  what changed on the server since. An older app's edit has no lines to
 *  merge from: only on an unchanged list, else the server wins */
export const restoreUnsaved = <T extends { id: string; updatedAt: string; items: IShoppingListItem[] }>(
  lists: T[],
  stored: unknown,
): { lists: T[]; restored: Map<string, IShoppingListItem[]> } => {
  const restored = new Map<string, IShoppingListItem[]>();
  if (!stored || typeof stored !== 'object') return { lists, restored };
  const edits = stored as Partial<TUnsavedLists>;
  const next = lists.map((list) => {
    const edit = edits[list.id];
    if (!edit || (edit.base !== list.updatedAt && !Array.isArray(edit.baseItems))) return list;
    const mine = parseStoredItems(edit.items);
    const items =
      edit.base === list.updatedAt ? mine : mergeLines(list.items, parseStoredItems(edit.baseItems), mine);
    // it got through after all (its answer was lost)
    if (isSameLines(items, list.items)) return list;
    restored.set(list.id, items);
    return { ...list, items };
  });
  return { lists: next, restored };
};
