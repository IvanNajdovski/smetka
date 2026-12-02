import type { IShoppingListItem } from './ShoppingList.context.types';
import { SHOPPING_LIST_DEFAULT_NAMES, SHOPPING_LIST_MAX_ITEMS, SHOPPING_LIST_MAX_QTY } from './ShoppingList.context.constants';

const UUID = /^[0-9a-f-]{36}$/i;

// the saved list, keeping only well-formed lines (storage is user-editable
// and may hold an older shape)
export const parseShoppingList = (raw: string | undefined): IShoppingListItem[] => {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const seen = new Set<string>();
    const items: IShoppingListItem[] = [];
    for (const row of data) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      if (typeof r.id !== 'string' || !UUID.test(r.id) || seen.has(r.id) || typeof r.name !== 'string') continue;
      seen.add(r.id);
      items.push({
        id: r.id,
        name: r.name,
        nameEn: typeof r.nameEn === 'string' ? r.nameEn : undefined,
        imageUrl: typeof r.imageUrl === 'string' ? r.imageUrl : undefined,
        qty: clampQty(Number(r.qty)),
        checked: r.checked === true,
        addedAt: typeof r.addedAt === 'number' ? r.addedAt : 0,
        department: parseDepartment(r.department),
      });
    }
    return items.slice(0, SHOPPING_LIST_MAX_ITEMS);
  } catch {
    return [];
  }
};

const parseDepartment = (value: unknown): IShoppingListItem['department'] => {
  if (!value || typeof value !== 'object') return undefined;
  const d = value as Record<string, unknown>;
  if (typeof d.id !== 'string' || typeof d.name !== 'string') return undefined;
  return {
    id: d.id,
    name: d.name,
    nameEn: typeof d.nameEn === 'string' ? d.nameEn : undefined,
    nameSq: typeof d.nameSq === 'string' ? d.nameSq : undefined,
  };
};

export const clampQty = (qty: number): number =>
  Number.isFinite(qty) ? Math.min(SHOPPING_LIST_MAX_QTY, Math.max(1, Math.round(qty))) : 1;

// a list's name for display: an untouched default name ("Листа за купување
// 2") in the page's language, any name the user typed as it is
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
