import type { IShoppingListItem } from './ShoppingList.context.types';
import { LINE_QTY_MAX } from '@smetka/validation';
import { roundQty } from '@smetka/api-client';

type Move = { original: string; id: string; name: string; nameEn: string | null; imageUrl: string | null };

// Mirror resolve_list_items for browser-only lists. The API flattens merge chains.
export function followListMerges(items: IShoppingListItem[], moves: Move[]) {
  const targets = new Map(moves.map((move) => [move.original, move]));
  const totals = new Map<string, number>();
  for (const item of items) {
    const id = targets.get(item.id)?.id ?? item.id;
    totals.set(id, (totals.get(id) ?? 0) + item.qty);
  }
  const rows = new Map<string, IShoppingListItem>();
  let changed = false;
  for (const item of items) {
    const move = targets.get(item.id);
    const id = move?.id ?? item.id;
    if ((totals.get(id) ?? 0) > LINE_QTY_MAX) {
      rows.set(item.id, item);
      continue;
    }
    if (move) changed = true;
    const previous = rows.get(id);
    rows.set(id, {
      ...(previous ?? (move ? { id, name: move.name, nameEn: move.nameEn ?? undefined, imageUrl: move.imageUrl ?? undefined } : item)),
      qty: roundQty((previous?.qty ?? 0) + item.qty),
      checked: (previous?.checked ?? true) && item.checked,
      addedAt: Math.min(previous?.addedAt ?? item.addedAt, item.addedAt),
    });
  }
  return changed ? [...rows.values()] : items;
}
