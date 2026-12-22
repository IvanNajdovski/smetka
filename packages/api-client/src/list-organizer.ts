import type { IShoppingListLine, IListPreferences } from '@smetka/shared-types';
import { LINE_QTY_MAX, LINE_QTY_MIN, type TOrganizeListsInput } from '@smetka/validation';

import { roundQty } from './quantity';

export const accents = ['#0c8069', '#3476c0', '#8b5fc4', '#d35b83', '#d18024', '#af5746', '#617946', '#627185'];
export const templates = [
  ['🛒', 'custom'],
  ['🏠', 'home'],
  ['🎒', 'school'],
  ['💪', 'protein'],
  ['🥗', 'sugar'],
  ['🌱', 'vegan'],
  ['🐾', 'pets'],
  ['🐶', 'dog'],
  ['🐱', 'cat'],
  ['🐦', 'birds'],
  ['🐠', 'fish'],
  ['🐰', 'small'],
  ['🧹', 'cleaning'],
  ['🧴', 'care'],
  ['🎉', 'party'],
  ['🏕️', 'travel'],
  ['💼', 'office'],
  ['👶', 'baby'],
] as const;
export const icons = [
  ...templates.map(([icon]) => icon),
  ...'🍎 🥦 🥑 🍞 🧀 🥛 🥚 🥩 🥜 🍕 🍫 ☕ 🎂 🏋️ 🏃 🚲 🏫 🌻 🐹 🐢 🐕 🐈 🦜 🐴 🦴 🎁 🧺 🌿 💊 👪 ⭐ ❤️'.split(' '),
];
export const listIcon = (l: IListPreferences) => l.icon || (l.forKids ? '🎒' : '🛒');
export const listAccent = (l: IListPreferences) => l.accent || accents[0];

type Source = { id: string; items: IShoppingListLine[] };
export const snapshot = ({ id, items }: Source) => ({
  id,
  lines: items.map(({ id, qty, checked, addedAt }) => ({ id, qty, checked, addedAt })),
});
export function combineLines(lists: Source[], selected?: string[]) {
  const lines = new Map<string, IShoppingListLine>();
  for (const list of lists)
    for (const item of list.items) {
      if (selected ? !selected.includes(item.id) : item.checked) continue;
      const previous = lines.get(item.id);
      lines.set(item.id, { ...item, qty: roundQty((previous?.qty ?? 0) + item.qty), checked: false });
    }
  return [...lines.values()];
}
export function prepareTrip(
  lists: Source[],
  ids: string[],
  mode: TOrganizeListsInput['mode'],
  selected: string[],
  name: string,
  quantities: Record<string, number>,
  destination?: string,
  archiveSources = false,
) {
  const split = mode === 'copy' || mode === 'move';
  const sources = lists.filter((l) => ids.includes(l.id));
  const rows = combineLines(sources, split ? selected : undefined);
  const invalid =
    !rows.length ||
    rows.length > 60 ||
    rows.some((r) => (quantities[r.id] ?? r.qty) > LINE_QTY_MAX || (quantities[r.id] ?? r.qty) < LINE_QTY_MIN);
  const input: TOrganizeListsInput = {
    mode,
    sources: sources.map(snapshot),
    name: destination ? undefined : name.trim(),
    selected: split ? selected : undefined,
    quantities: split ? undefined : quantities,
    destination,
    archiveSources,
  };
  return { rows, input, invalid: invalid || (!destination && !name.trim()) };
}

/**
 * What finishing a trip will tick on each source list (the API's finish
 * rules, docs/shopping-flow.md section 5): the trip's ticked lines that the
 * list still has, unchanged and unticked. Kept for the finish's Undo
 * (`mode: 'reopen'`), which unticks exactly these.
 */
export const finishTicks = (
  trip: Source & { tripSources?: { id: string; lines: { id: string; qty: number; addedAt: number }[] }[] },
  lists: Source[],
): Record<string, string[]> => {
  const bought = new Set(trip.items.filter((i) => i.checked).map((i) => i.id));
  const ticks: Record<string, string[]> = {};
  for (const source of trip.tripSources ?? []) {
    const list = lists.find((l) => l.id === source.id);
    if (!list) continue;
    const ids = list.items
      .filter((item) => {
        const original = source.lines.find((l) => l.id === item.id);
        return original && bought.has(item.id) && !item.checked && original.addedAt === item.addedAt && original.qty === item.qty;
      })
      .map((item) => item.id);
    if (ids.length) ticks[list.id] = ids;
  }
  return ticks;
};
