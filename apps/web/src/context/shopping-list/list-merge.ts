import type { ISavedShoppingList, IShoppingListLine } from '@smetka/shared-types';
import { SHOPPING_LIST_MAX_ITEMS } from './ShoppingList.context.constants';

export type ListContent = Pick<ISavedShoppingList, 'name' | 'items' | 'forKids' | 'preferredChainId' | 'icon' | 'accent' | 'budget' | 'pinned' | 'archived'>;
export interface Edit {
  id: string;
  before: ListContent;
  after: ListContent;
}

const changed = (a: IShoppingListLine, b: IShoppingListLine) => a.qty !== b.qty || a.checked !== b.checked;

// Replay only fields changed locally. A tick must never restore an old quantity.
// Prefer the local value for display, but require a decision before sending a conflict.
export function mergeEdit(server: ListContent, { before, after }: Edit) {
  let conflict = false;
  function choose<T>(base: T, mine: T, theirs: T) {
    if (mine === base) return theirs;
    if (theirs !== base && mine !== theirs) conflict = true;
    return mine;
  }
  const name = choose(before.name, after.name, server.name);
  const rows = new Map(server.items.map((row) => [row.id, row]));
  const old = new Map(before.items.map((row) => [row.id, row]));
  const local = new Map(after.items.map((row) => [row.id, row]));
  for (const [id, base] of old) {
    const remote = rows.get(id);
    const mine = local.get(id);
    if (!mine) {
      if (remote && changed(remote, base)) conflict = true;
      rows.delete(id);
    } else if (!remote) {
      if (changed(mine, base)) {
        conflict = true;
        rows.set(id, mine);
      }
    } else {
      rows.set(id, {
        ...remote,
        qty: choose(base.qty, mine.qty, remote.qty),
        checked: choose(base.checked, mine.checked, remote.checked),
        department: mine.department?.id !== base.department?.id ? mine.department : remote.department,
      });
    }
  }
  for (const [id, mine] of local) {
    if (old.has(id)) continue;
    const remote = rows.get(id);
    if (remote && changed(remote, mine)) conflict = true;
    rows.set(id, mine);
  }
  const items = [...rows.values()];
  const forKids = choose(before.forKids, after.forKids, server.forKids);
  const preferredChainId = choose(before.preferredChainId, after.preferredChainId, server.preferredChainId);
  const settings: Partial<ListContent> = {};
  for(const key of ['icon','accent','budget','pinned','archived'] as const){
    const value=choose(before[key],after[key],server[key]);
    if(value!==undefined)Object.assign(settings,{[key]:value});
  }
  return { name, items, ...settings, ...(forKids !== undefined ? { forKids } : {}), ...(preferredChainId !== undefined ? { preferredChainId } : {}), conflict: conflict || items.length > SHOPPING_LIST_MAX_ITEMS };
}
