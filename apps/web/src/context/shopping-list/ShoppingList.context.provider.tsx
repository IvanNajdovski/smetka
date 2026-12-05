'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { ILandingDepartmentRef, ISavedShoppingList } from '@smetka/shared-types';

import {
  createShoppingList,
  deleteShoppingList,
  shareShoppingList,
  getShoppingLists,
  updateShoppingList,
} from '@/api/services/shopping-lists/shopping-lists.service';
import { useAuth } from '@/context/auth/useAuth.hook';
import { LocalStorageService } from '@/utils/services/local-storage.services';

import { ShoppingListContext } from './ShoppingList.context';
import {
  SHOPPING_LIST_CURRENT_KEY,
  SHOPPING_LIST_MAX_ITEMS,
  SHOPPING_LIST_SAVE_DELAY_MS,
  SHOPPING_LIST_STORAGE_KEY,
} from './ShoppingList.context.constants';
import { clampQty, localizeListName, parseShoppingList } from './ShoppingList.context.helpers';
import type {
  IShoppingListContextValue,
  IShoppingListItem,
  IShoppingListProviderProps,
  TShoppingListProduct,
} from './ShoppingList.context.types';

type TChange = (current: IShoppingListItem[]) => IShoppingListItem[];

// Signed out, the list lives in the browser (localStorage): read after mount
// (the server renders an empty list, so the first paint matches), saved on
// every change, kept in step across tabs. Signed in, the account's lists are
// loaded instead: edits show at once and are written to the server once
// they settle. The first sign-in moves the browser's list into the account
// (or, with nothing there, starts "My list" from the user's favourites).
export const ShoppingListProvider = ({ children }: IShoppingListProviderProps) => {
  const t = useTranslations('ShoppingList');
  const { isAuthenticated, user } = useAuth();
  const userId = isAuthenticated ? user?.id : undefined;

  const [guestItems, setGuestItems] = useState<IShoppingListItem[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  // the account's lists; undefined while signed out or loading
  const [saved, setSaved] = useState<ISavedShoppingList[] | undefined>();
  const [currentListId, setCurrentListId] = useState<string | undefined>();
  // a failed load shows an error with Retry; each retry bumps the attempt
  const [isLoadFailed, setIsLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const pending = useRef(new Map<string, IShoppingListItem[]>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // the user whose lists are loaded (or loading): loads once per sign-in,
  // even when React runs the effect twice
  const loadedFor = useRef<string | undefined>(undefined);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the browser's saved list once, after hydration
    setGuestItems(parseShoppingList(LocalStorageService.get(SHOPPING_LIST_STORAGE_KEY)));
    setIsHydrated(true);
    const onStorage = (e: StorageEvent) => {
      if (e.key === SHOPPING_LIST_STORAGE_KEY) setGuestItems(parseShoppingList(e.newValue ?? undefined));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // writes every list edited since the last save
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const writes = [...pending.current];
    pending.current.clear();
    for (const [id, items] of writes) void updateShoppingList(id, { items }).catch(() => undefined);
  }, []);

  // signed in: load the account's lists (moving the browser's list in first)
  useEffect(() => {
    if (!userId || !isHydrated) {
      loadedFor.current = undefined;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- signed out: back to the browser's list
      setSaved(undefined);
      return;
    }
    if (loadedFor.current === userId) return;
    loadedFor.current = userId;
    (async () => {
      let lists = await getShoppingLists();
      const local = parseShoppingList(LocalStorageService.get(SHOPPING_LIST_STORAGE_KEY));
      if (local.length > 0) {
        lists = [await createShoppingList({ name: t('defaultListName'), items: local }), ...lists];
        LocalStorageService.delete(SHOPPING_LIST_STORAGE_KEY);
        setGuestItems([]);
      } else if (lists.length === 0) {
        lists = [await createShoppingList({ name: t('defaultListName'), fromFavourites: true })];
      }
      if (loadedFor.current !== userId) return;
      const remembered = LocalStorageService.get(SHOPPING_LIST_CURRENT_KEY);
      setSaved(lists.map((l) => ({ ...l, items: parseShoppingList(JSON.stringify(l.items)) })));
      setCurrentListId(lists.some((l) => l.id === remembered) ? remembered : lists[0]?.id);
    })().catch(() => {
      // Retry (retryLoad) loads again
      loadedFor.current = undefined;
      setIsLoadFailed(true);
    });
  }, [userId, isHydrated, t, loadAttempt]);

  const retryLoad = useCallback(() => {
    setIsLoadFailed(false);
    setLoadAttempt((n) => n + 1);
  }, []);

  // nothing unsaved is lost when the tab is hidden or closed
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, [flush]);

  const isSaved = saved !== undefined && currentListId !== undefined;
  const items = useMemo(
    () => (isSaved ? (saved.find((l) => l.id === currentListId)?.items ?? []) : guestItems),
    [isSaved, saved, currentListId, guestItems],
  );

  // every change goes through here: state and storage (or the server) together
  const update = useCallback(
    (change: TChange) => {
      if (isSaved) {
        const id = currentListId;
        setSaved((lists) =>
          lists?.map((l) => {
            if (l.id !== id) return l;
            const next = change(l.items);
            if (next === l.items) return l;
            pending.current.set(id, next);
            clearTimeout(timer.current);
            timer.current = setTimeout(flush, SHOPPING_LIST_SAVE_DELAY_MS);
            return { ...l, items: next, updatedAt: new Date().toISOString() };
          }),
        );
        return;
      }
      setGuestItems((current) => {
        const next = change(current);
        if (next === current) return current;
        if (next.length === 0) LocalStorageService.delete(SHOPPING_LIST_STORAGE_KEY);
        else LocalStorageService.set(SHOPPING_LIST_STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    },
    [isSaved, currentListId, flush],
  );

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
  const removeMany = useCallback(
    (ids: string[]) => {
      const gone = new Set(ids);
      update((current) => current.filter((i) => !gone.has(i.id)));
    },
    [update],
  );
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
  // nothing new: the same array, so nothing re-renders or is saved
  const rememberDepartments = useCallback(
    (byId: Map<string, ILandingDepartmentRef>) =>
      update((current) =>
        !current.some((i) => byId.has(i.id) && byId.get(i.id)?.id !== i.department?.id)
          ? current
          : current.map((i) => (byId.has(i.id) ? { ...i, department: byId.get(i.id) } : i)),
      ),
    [update],
  );

  const switchList = useCallback(
    (id: string) => {
      flush();
      setCurrentListId(id);
      LocalStorageService.set(SHOPPING_LIST_CURRENT_KEY, id);
    },
    [flush],
  );
  const createList = useCallback(
    async (name: string, fromFavourites: boolean) => {
      flush();
      const list = await createShoppingList({ name, fromFavourites });
      setSaved((lists) => [{ ...list, items: parseShoppingList(JSON.stringify(list.items)) }, ...(lists ?? [])]);
      setCurrentListId(list.id);
      LocalStorageService.set(SHOPPING_LIST_CURRENT_KEY, list.id);
      return list.id;
    },
    [flush],
  );
  const renameList = useCallback(
    (name: string) => {
      const id = currentListId;
      const trimmed = name.trim().slice(0, 60);
      if (!id || !trimmed) return;
      setSaved((lists) => lists?.map((l) => (l.id === id ? { ...l, name: trimmed } : l)));
      void updateShoppingList(id, { name: trimmed }).catch(() => undefined);
    },
    [currentListId],
  );
  const setShared = useCallback(async (id: string, isShared: boolean) => {
    const list = await shareShoppingList(id, isShared);
    setSaved((lists) => lists?.map((l) => (l.id === id ? { ...l, shareToken: list.shareToken } : l)));
    return list.shareToken;
  }, []);
  const importList = useCallback(
    async (name: string, lines: IShoppingListItem[]) => {
      flush();
      const now = Date.now();
      const list = await createShoppingList({
        name: name.trim().slice(0, 60),
        items: lines.map((l, i) => ({ ...l, checked: false, addedAt: now + i })),
      });
      setSaved((lists) => [{ ...list, items: parseShoppingList(JSON.stringify(list.items)) }, ...(lists ?? [])]);
      setCurrentListId(list.id);
      LocalStorageService.set(SHOPPING_LIST_CURRENT_KEY, list.id);
      return list.id;
    },
    [flush],
  );
  // the open list, or another (the Lists page's cards)
  const deleteList = useCallback(async (listId?: string) => {
    const id = listId ?? currentListId;
    if (!id || !saved) return undefined;
    pending.current.delete(id);
    await deleteShoppingList(id);
    let rest = saved.filter((l) => l.id !== id);
    if (rest.length === 0) rest = [await createShoppingList({ name: t('defaultListName') })];
    setSaved(rest);
    const open = id === currentListId ? rest[0].id : currentListId;
    setCurrentListId(open);
    if (open) LocalStorageService.set(SHOPPING_LIST_CURRENT_KEY, open);
    return open;
  }, [currentListId, saved, t]);

  const value = useMemo<IShoppingListContextValue>(() => {
    const ids = new Set(items.map((i) => i.id));
    return {
      items,
      isHydrated,
      isSaved,
      isLoadFailed,
      retryLoad,
      lists: (saved ?? []).map((l) => ({
        id: l.id,
        name: localizeListName(l.name, t('defaultListName'), (number) => t('newListName', { number })),
        count: l.items.length,
        items: l.items,
        updatedAt: l.updatedAt,
        ...(l.shareToken ? { shareToken: l.shareToken } : {}),
      })),
      currentListId: isSaved ? currentListId : undefined,
      switchList,
      createList,
      renameList,
      setShared,
      importList,
      deleteList,
      removeMany,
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
  }, [
    items,
    isHydrated,
    isSaved,
    isLoadFailed,
    retryLoad,
    saved,
    currentListId,
    switchList,
    createList,
    renameList,
    setShared,
    importList,
    deleteList,
    removeMany,
    add,
    remove,
    toggle,
    setQty,
    toggleChecked,
    clearChecked,
    clear,
    rememberDepartments,
    t,
  ]);

  return <ShoppingListContext.Provider value={value}>{children}</ShoppingListContext.Provider>;
};
