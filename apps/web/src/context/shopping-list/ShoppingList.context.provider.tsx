'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import type { ILandingDepartmentRef } from '@smetka/shared-types';

import { LocalStorageService } from '@/utils/services/local-storage.services';

import { ShoppingListContext } from './ShoppingList.context';
import { SHOPPING_LIST_MAX_ITEMS, SHOPPING_LIST_STORAGE_KEY } from './ShoppingList.context.constants';
import { clampQty, parseShoppingList } from './ShoppingList.context.helpers';
import type {
  IShoppingListContextValue,
  IShoppingListItem,
  IShoppingListProviderProps,
  TShoppingListProduct,
} from './ShoppingList.context.types';

// The shopping list lives in the browser (localStorage), so it works with no
// account. Read after mount (the server renders an empty list, so the first
// paint matches), saved on every change, and kept in step across tabs.
export const ShoppingListProvider = ({ children }: IShoppingListProviderProps) => {
  const [items, setItems] = useState<IShoppingListItem[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the browser's saved list once, after hydration
    setItems(parseShoppingList(LocalStorageService.get(SHOPPING_LIST_STORAGE_KEY)));
    setIsHydrated(true);
    const onStorage = (e: StorageEvent) => {
      if (e.key === SHOPPING_LIST_STORAGE_KEY) setItems(parseShoppingList(e.newValue ?? undefined));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // every change goes through here: state and storage together
  const update = useCallback((change: (current: IShoppingListItem[]) => IShoppingListItem[]) => {
    setItems((current) => {
      const next = change(current);
      if (next.length === 0) LocalStorageService.delete(SHOPPING_LIST_STORAGE_KEY);
      else LocalStorageService.set(SHOPPING_LIST_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const add = useCallback(
    (product: TShoppingListProduct) =>
      update((current) =>
        current.some((i) => i.id === product.id) || current.length >= SHOPPING_LIST_MAX_ITEMS
          ? current
          : [...current, { ...product, qty: 1, checked: false, addedAt: Date.now() }],
      ),
    [update],
  );
  const remove = useCallback((id: string) => update((current) => current.filter((i) => i.id !== id)), [update]);
  const toggle = useCallback(
    (product: TShoppingListProduct) =>
      update((current) =>
        current.some((i) => i.id === product.id)
          ? current.filter((i) => i.id !== product.id)
          : current.length >= SHOPPING_LIST_MAX_ITEMS
            ? current
            : [...current, { ...product, qty: 1, checked: false, addedAt: Date.now() }],
      ),
    [update],
  );
  const setQty = useCallback(
    (id: string, qty: number) => update((current) => current.map((i) => (i.id === id ? { ...i, qty: clampQty(qty) } : i))),
    [update],
  );
  const toggleChecked = useCallback(
    (id: string) => update((current) => current.map((i) => (i.id === id ? { ...i, checked: !i.checked } : i))),
    [update],
  );
  const clearChecked = useCallback(() => update((current) => current.filter((i) => !i.checked)), [update]);
  const clear = useCallback(() => update(() => []), [update]);
  const rememberDepartments = useCallback(
    (byId: Map<string, ILandingDepartmentRef>) =>
      setItems((current) => {
        // nothing new: the same array, so nothing re-renders or is saved
        if (!current.some((i) => byId.has(i.id) && byId.get(i.id)?.id !== i.department?.id)) return current;
        const next = current.map((i) => (byId.has(i.id) ? { ...i, department: byId.get(i.id) } : i));
        LocalStorageService.set(SHOPPING_LIST_STORAGE_KEY, JSON.stringify(next));
        return next;
      }),
    [],
  );

  const value = useMemo<IShoppingListContextValue>(() => {
    const ids = new Set(items.map((i) => i.id));
    return {
      items,
      isHydrated,
      has: (id) => ids.has(id),
      add,
      remove,
      toggle,
      setQty,
      toggleChecked,
      clearChecked,
      clear,
      rememberDepartments,
    };
  }, [items, isHydrated, add, remove, toggle, setQty, toggleChecked, clearChecked, clear, rememberDepartments]);

  return <ShoppingListContext.Provider value={value}>{children}</ShoppingListContext.Provider>;
};
