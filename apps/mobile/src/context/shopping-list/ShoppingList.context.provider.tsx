import { useCallback, useEffect, useMemo, useState } from 'react';

import { SHOPPING_LIST_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { StorageServices } from '@/utils/services/storage.services';

import { ShoppingListContext } from './ShoppingList.context';
import { addItem, parseStoredItems, removeItem, setItemQty, toggleItemChecked } from './ShoppingList.context.helpers';
import type { IShoppingListItem, IShoppingListProviderProps, TShoppingListProduct } from './ShoppingList.context.types';

// The shopping list saved on the phone, which works without an account
// (docs/tasks/mobile-app.md). Lists synced with the account come with
// sign-in work (step 4); then this becomes the signed-out copy, as on web.
export const ShoppingListProvider = ({ children }: IShoppingListProviderProps) => {
  const [items, setItems] = useState<IShoppingListItem[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);

  const ids = useMemo(() => new Set(items.map((item) => item.id)), [items]);

  // every edit is saved whole; the list is small (at most 60 lines)
  const update = useCallback((edit: (current: IShoppingListItem[]) => IShoppingListItem[]) => {
    setItems((current) => {
      const next = edit(current);
      if (next !== current) void StorageServices.set(SHOPPING_LIST_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const add = useCallback((product: TShoppingListProduct) => update((c) => addItem(c, product, Date.now())), [update]);
  const remove = useCallback((id: string) => update((c) => removeItem(c, id)), [update]);
  const toggle = useCallback(
    (product: TShoppingListProduct) =>
      update((c) => (c.some((item) => item.id === product.id) ? removeItem(c, product.id) : addItem(c, product, Date.now()))),
    [update],
  );
  const setQty = useCallback((id: string, qty: number) => update((c) => setItemQty(c, id, qty)), [update]);
  const toggleChecked = useCallback((id: string) => update((c) => toggleItemChecked(c, id)), [update]);
  const clear = useCallback(() => update(() => []), [update]);
  const has = useCallback((id: string) => ids.has(id), [ids]);

  useEffect(() => {
    void StorageServices.get<unknown>(SHOPPING_LIST_STORAGE_KEY)
      .then((saved) => setItems(parseStoredItems(saved)))
      .finally(() => setIsHydrated(true));
  }, []);

  return (
    <ShoppingListContext.Provider
      value={{ items, isHydrated, has, add, remove, toggle, setQty, toggleChecked, clear }}
    >
      {children}
    </ShoppingListContext.Provider>
  );
};
