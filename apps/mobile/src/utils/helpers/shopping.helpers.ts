import type { IReceiptLineWithProduct } from '@smetka/shared-types';
import { SHOPPING_LIST_MAX_ITEMS, SHOPPING_LIST_MAX_QTY } from '@/context/shopping-list/ShoppingList.context.constants';
import type { IShoppingListItem } from '@/context/shopping-list/ShoppingList.context.types';

export const unitCost = (price: number, size?: { value: number; unit: string; packageSize: number }) => {
  if (!size || size.value <= 0 || size.packageSize <= 0 || !['kg', 'g', 'l', 'ml'].includes(size.unit)) return;
  const perPack = size.value * size.packageSize;
  return {
    unit: ['g', 'kg'].includes(size.unit) ? 'kg' : 'l',
    price: (price * (['g', 'ml'].includes(size.unit) ? 1000 : 1)) / perPack,
  };
};

export const listEstimate = (items: IShoppingListItem[], prices: Map<string, number>) => {
  let basket = 0,
    total = 0,
    missing = 0,
    done = 0;
  for (const item of items) {
    if (item.checked) done++;
    const price = prices.get(item.id);
    if (price === undefined) {
      missing++;
      continue;
    }
    total += price * item.qty;
    if (item.checked) basket += price * item.qty;
  }
  return { basket, total, missing, done };
};

// Only whole quantities fit the shopping-list format. Keep existing lines intact.
export const receiptAdditions = (lines: IReceiptLineWithProduct[], items: IShoppingListItem[]) => {
  const existing = new Set(items.map((i) => i.id));
  const additions = new Map<string, IShoppingListItem>();
  for (const line of lines) {
    const id = line.goldProductId;
    if (!id || existing.has(id) || !Number.isInteger(line.qty) || line.qty <= 0) continue;
    const qty = (additions.get(id)?.qty ?? 0) + line.qty;
    if (qty > SHOPPING_LIST_MAX_QTY) {
      existing.add(id);
      additions.delete(id);
      continue;
    }
    additions.set(id, {
      id,
      name: line.productName ?? line.rawString,
      nameEn: line.productNameEn,
      imageUrl: line.productImageUrl,
      qty,
      checked: false,
      addedAt: Date.now(),
    });
  }
  return [...additions.values()].slice(0, Math.max(0, SHOPPING_LIST_MAX_ITEMS - items.length));
};

// Only suggest regular purchases, and stop suggesting after two missed cycles.
export function restockInterval(days: string[] = [], now = Date.now()) {
  if (days.length < 3) return;
  const dates = days.map((day) => Date.parse(day) / 86400000);
  const gaps = dates
    .slice(1)
    .map((date, i) => dates[i] - date)
    .sort((a, b) => a - b);
  const interval = gaps[Math.floor(gaps.length / 2)];
  const elapsed = Math.floor(now / 86400000) - dates[0];
  if (
    interval >= 2 &&
    interval <= 60 &&
    gaps[0] >= interval * 0.6 &&
    gaps[gaps.length - 1] <= interval * 1.5 &&
    elapsed >= interval - 1 &&
    elapsed <= interval * 3
  )
    return interval;
}
