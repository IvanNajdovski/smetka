import { describe, expect, it } from 'vitest';

import { SHOPPING_LIST_MAX_ITEMS } from './ShoppingList.context.constants';
import {
  mergeLines,
  restoreUnsaved,
  addItem,
  localizeListName,
  parseStoredItems,
  removeItem,
  setItemQty,
  toggleItemChecked,
} from './ShoppingList.context.helpers';

const milk = { id: 'a', name: 'Млеко' };

describe('shopping list edits', () => {
  it('adds once, with qty 1, unchecked', () => {
    const items = addItem([], milk, 5);
    expect(items).toEqual([{ id: 'a', name: 'Млеко', qty: 1, checked: false, addedAt: 5 }]);
    expect(addItem(items, milk, 6)).toBe(items);
  });

  it('drops the oldest line past the limit', () => {
    let items = addItem([], milk, 0);
    for (let i = 0; i < SHOPPING_LIST_MAX_ITEMS; i++) items = addItem(items, { id: `p${i}`, name: 'x' }, i + 1);
    expect(items).toHaveLength(SHOPPING_LIST_MAX_ITEMS);
    expect(items.some((item) => item.id === 'a')).toBe(false);
  });

  it('sets qty within 1-99 and removes at 0', () => {
    const items = addItem([], milk, 0);
    expect(setItemQty(items, 'a', 3)[0].qty).toBe(3);
    expect(setItemQty(items, 'a', 500)[0].qty).toBe(99);
    expect(setItemQty(items, 'a', 0.3)[0].qty).toBe(0.3);
    expect(setItemQty(items, 'a', 0)).toEqual([]);
  });

  it('toggles checked and removes', () => {
    const items = addItem([], milk, 0);
    expect(toggleItemChecked(items, 'a')[0].checked).toBe(true);
    expect(removeItem(items, 'a')).toEqual([]);
  });

  it('keeps only well-formed stored lines', () => {
    expect(parseStoredItems(null)).toEqual([]);
    expect(parseStoredItems([{ id: 'a', name: 'x', qty: 1 }, { id: 3 }, 'junk'])).toHaveLength(1);
  });
});

describe('localizeListName', () => {
  const show = (name: string) => localizeListName(name, 'Shopping list', (n) => `Shopping list ${n}`);

  it('shows default names in the app language and typed names as they are', () => {
    expect(show('Листа за пазарување')).toBe('Shopping list');
    expect(show('Листа за пазарување 2')).toBe('Shopping list 2');
    // the default name before the wording changed
    expect(show('Листа за купување')).toBe('Shopping list');
    expect(show('Lista e blerjeve 3')).toBe('Shopping list 3');
    expect(show('Викенд')).toBe('Викенд');
    expect(show('Листа за купување за викенд')).toBe('Листа за купување за викенд');
  });
});

describe('mergeLines', () => {
  const at = (id: string, qty = 1, checked = false) => ({ id, name: id, qty, checked, addedAt: 1 });

  it.each([
    ['both added', [at('a'), at('web')], [at('a')], [at('a'), at('mine')], [at('a'), at('web'), at('mine')]],
    ['a tick there, an amount here', [at('a', 1, true)], [at('a')], [at('a', 3)], [at('a', 3, true)]],
    ['one amount changed on both: the phone', [at('a', 2)], [at('a')], [at('a', 3)], [at('a', 3)]],
    ['taken off here', [at('a'), at('web')], [at('a')], [], [at('web')]],
    ['taken off there', [], [at('a')], [at('a')], []],
    ['taken off here, changed there: stays', [at('a', 1, true)], [at('a')], [], [at('a', 1, true)]],
    ['taken off there, changed here: stays', [], [at('a')], [at('a', 3)], [at('a', 3)]],
  ])('%s', (_, server, base, mine, merged) => {
    expect(mergeLines(server, base, mine)).toEqual(merged);
  });
});

describe('restoreUnsaved', () => {
  const line = { id: 'a', name: 'Млеко', qty: 2, checked: true, addedAt: 1 };
  const lists = [
    { id: 'l1', updatedAt: 't1', items: [] },
    { id: 'l2', updatedAt: 't2-new', items: [] },
  ];

  it('puts edits back on lists unchanged on the server, and only those', () => {
    const { lists: next, restored } = restoreUnsaved(lists, {
      l1: { items: [line], base: 't1' },
      l2: { items: [line], base: 't2-old' },
      gone: { items: [line], base: 'x' },
    });
    expect(next[0].items).toEqual([line]);
    expect(next[1].items).toEqual([]);
    expect([...restored.keys()]).toEqual(['l1']);
  });

  it('merges into a list changed elsewhere, and restores nothing already there', () => {
    const tea = { ...line, id: 'b' };
    const server = [{ id: 'l', updatedAt: 't2', items: [tea] }];
    const { lists: merged, restored } = restoreUnsaved(server, { l: { items: [line], base: 't1', baseItems: [] } });
    expect(merged[0].items).toEqual([tea, line]);
    expect(restored.size).toBe(1);
    expect(restoreUnsaved(server, { l: { items: [tea], base: 't1', baseItems: [] } }).restored.size).toBe(0);
  });

  it('ignores nothing or junk', () => {
    expect(restoreUnsaved(lists, null).restored.size).toBe(0);
    expect(restoreUnsaved(lists, 'x').lists).toBe(lists);
  });
});
