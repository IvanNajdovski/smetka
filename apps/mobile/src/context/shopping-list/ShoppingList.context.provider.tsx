import type { ISavedShoppingList } from '@smetka/shared-types';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useTranslations } from 'use-intl';

import {
  createShoppingList,
  deleteShoppingList,
  getShoppingLists,
  shareShoppingList,
  updateShoppingList,
} from '@/api/services/shopping-lists/shopping-lists.service';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useLocale } from '@/context/locale/useLocale.hook';
import { SHOPPING_LIST_CURRENT_STORAGE_KEY, SHOPPING_LIST_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { StorageServices } from '@/utils/services/storage.services';

import { ShoppingListContext } from './ShoppingList.context';
import {
  SHOPPING_LIST_DEFAULT_NAME_BY_LOCALE,
  SHOPPING_LIST_MAX_ITEMS,
  SHOPPING_LIST_SAVE_DELAY_MS,
} from './ShoppingList.context.constants';
import {
  addItem,
  localizeListName,
  parseStoredItems,
  removeItem,
  setItemQty,
  toggleItemChecked,
} from './ShoppingList.context.helpers';
import type { IShoppingListItem, IShoppingListProviderProps, TShoppingListProduct } from './ShoppingList.context.types';

type TChange = (current: IShoppingListItem[]) => IShoppingListItem[];

interface ISavedList extends Omit<ISavedShoppingList, 'items'> {
  items: IShoppingListItem[];
}

const toSavedList = (list: ISavedShoppingList): ISavedList => ({ ...list, items: parseStoredItems(list.items) });

// apps/web's shopping list context. Signed out, the list lives on the phone
// (smetka.list.v1). Signed in, the account's lists (/shopping-lists): the
// first sign-in moves the phone's list in (or starts one from the
// favourites), edits show at once and are written whole 600 ms after the
// last one and when the app goes to the background.
export const ShoppingListProvider = ({ children }: IShoppingListProviderProps) => {
  const t = useTranslations('List');
  const { locale } = useLocale();
  const { isAuthenticated, user } = useAuth();
  const userId = isAuthenticated ? user?.id : undefined;

  const [guestItems, setGuestItems] = useState<IShoppingListItem[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  // the account's lists; undefined while signed out or loading
  const [saved, setSaved] = useState<ISavedList[]>();
  const [currentListId, setCurrentListId] = useState<string>();
  const [isLoadFailed, setIsLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const pending = useRef(new Map<string, IShoppingListItem[]>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // the user whose lists are loaded (or loading): once per sign-in
  const loadedFor = useRef<string | undefined>(undefined);

  // shown for any list still named a default; created lists get the stored name
  const defaultName = t('defaultListName');
  const newListName = SHOPPING_LIST_DEFAULT_NAME_BY_LOCALE[locale] ?? SHOPPING_LIST_DEFAULT_NAME_BY_LOCALE.mk;

  // writes every list edited since the last save
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const writes = [...pending.current];
    pending.current.clear();
    for (const [id, items] of writes) void updateShoppingList(id, { items }).catch(() => undefined);
  }, []);

  const rememberCurrent = (id: string) => void StorageServices.set(SHOPPING_LIST_CURRENT_STORAGE_KEY, id);

  const isSaved = saved !== undefined && currentListId !== undefined;
  const items = useMemo(
    () => (isSaved ? (saved.find((list) => list.id === currentListId)?.items ?? []) : guestItems),
    [isSaved, saved, currentListId, guestItems],
  );
  const ids = useMemo(() => new Set(items.map((item) => item.id)), [items]);

  // every change goes through here: state and the phone (or the account) together
  const update = useCallback(
    (change: TChange) => {
      if (isSaved) {
        const id = currentListId;
        setSaved((lists) =>
          lists?.map((list) => {
            if (list.id !== id) return list;
            const next = change(list.items);
            if (next === list.items) return list;
            pending.current.set(id, next);
            clearTimeout(timer.current);
            timer.current = setTimeout(flush, SHOPPING_LIST_SAVE_DELAY_MS);
            return { ...list, items: next, updatedAt: new Date().toISOString() };
          }),
        );
        return;
      }
      setGuestItems((current) => {
        const next = change(current);
        if (next !== current) void StorageServices.set(SHOPPING_LIST_STORAGE_KEY, next);
        return next;
      });
    },
    [isSaved, currentListId, flush],
  );

  const add = useCallback((product: TShoppingListProduct) => update((c) => addItem(c, product, Date.now())), [update]);
  const remove = useCallback((id: string) => update((c) => removeItem(c, id)), [update]);
  const toggle = useCallback(
    (product: TShoppingListProduct) =>
      update((c) =>
        c.some((item) => item.id === product.id) ? removeItem(c, product.id) : addItem(c, product, Date.now()),
      ),
    [update],
  );
  const setQty = useCallback((id: string, qty: number) => update((c) => setItemQty(c, id, qty)), [update]);
  const toggleChecked = useCallback((id: string) => update((c) => toggleItemChecked(c, id)), [update]);
  const clear = useCallback(() => update(() => []), [update]);
  const has = useCallback((id: string) => ids.has(id), [ids]);

  const retryLoad = useCallback(() => {
    setIsLoadFailed(false);
    setLoadAttempt((n) => n + 1);
  }, []);

  const switchList = useCallback(
    (id: string) => {
      flush();
      setCurrentListId(id);
      rememberCurrent(id);
    },
    [flush],
  );

  const createList = useCallback(
    async (name: string, fromFavourites: boolean) => {
      flush();
      const list = toSavedList(await createShoppingList({ name, fromFavourites }));
      setSaved((lists) => [list, ...(lists ?? [])]);
      setCurrentListId(list.id);
      rememberCurrent(list.id);
    },
    [flush],
  );

  const renameList = useCallback(
    (name: string) => {
      const id = currentListId;
      const trimmed = name.trim().slice(0, 60);
      if (!id || !trimmed) return;
      setSaved((lists) => lists?.map((list) => (list.id === id ? { ...list, name: trimmed } : list)));
      void updateShoppingList(id, { name: trimmed }).catch(() => undefined);
    },
    [currentListId],
  );

  const deleteList = useCallback(async () => {
    const id = currentListId;
    if (!id || !saved) return;
    pending.current.delete(id);
    await deleteShoppingList(id);
    let rest = saved.filter((list) => list.id !== id);
    if (rest.length === 0) rest = [toSavedList(await createShoppingList({ name: newListName }))];
    setSaved(rest);
    setCurrentListId(rest[0].id);
    rememberCurrent(rest[0].id);
  }, [currentListId, saved, newListName]);

  // the phone's list, read once
  useEffect(() => {
    void StorageServices.get<unknown>(SHOPPING_LIST_STORAGE_KEY)
      .then((stored) => setGuestItems(parseStoredItems(stored)))
      .finally(() => setIsHydrated(true));
  }, []);

  // signed in: load the account's lists, moving the phone's list in first
  useEffect(() => {
    if (!userId || !isHydrated) {
      loadedFor.current = undefined;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- signed out: back to the phone's list (as apps/web)
      setSaved(undefined);
      setCurrentListId(undefined);
      return;
    }
    if (loadedFor.current === userId) return;
    loadedFor.current = userId;
    (async () => {
      let lists = (await getShoppingLists()).map(toSavedList);
      const local = parseStoredItems(await StorageServices.get<unknown>(SHOPPING_LIST_STORAGE_KEY));
      if (local.length > 0) {
        lists = [toSavedList(await createShoppingList({ name: newListName, items: local })), ...lists];
        await StorageServices.delete(SHOPPING_LIST_STORAGE_KEY);
        setGuestItems([]);
      } else if (lists.length === 0) {
        lists = [toSavedList(await createShoppingList({ name: newListName, fromFavourites: true }))];
      }
      if (loadedFor.current !== userId) return;
      const remembered = await StorageServices.get<string>(SHOPPING_LIST_CURRENT_STORAGE_KEY);
      setSaved(lists);
      setCurrentListId(lists.some((list) => list.id === remembered) ? (remembered ?? undefined) : lists[0]?.id);
    })().catch(() => {
      loadedFor.current = undefined;
      setIsLoadFailed(true);
    });
    // newListName follows the language; a language change doesn't reload
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, isHydrated, loadAttempt]);

  // nothing unsaved is lost when the app goes to the background
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flush();
    });
    return () => {
      subscription.remove();
      flush();
    };
  }, [flush]);

  const lists = useMemo(
    () =>
      (saved ?? []).map((list) => ({
        id: list.id,
        name: localizeListName(list.name, defaultName, (number) => t('newListName', { number })),
        count: list.items.length,
        shareToken: list.shareToken,
      })),
    [saved, defaultName, t],
  );

  return (
    <ShoppingListContext.Provider
      value={{
        items,
        isHydrated,
        isSaved,
        isLoadFailed,
        retryLoad,
        lists,
        currentListId: isSaved ? currentListId : undefined,
        setShared: async (id, enabled) => {
          const { shareToken } = await shareShoppingList(id, enabled);
          setSaved((current) => current?.map((list) => (list.id === id ? { ...list, shareToken } : list)));
        },
        switchList,
        createList,
        renameList,
        deleteList,
        has,
        add,
        remove,
        toggle,
        addMany: (lines) =>
          update((current) =>
            [...current, ...lines.filter((line) => !current.some((item) => item.id === line.id))].slice(
              0,
              SHOPPING_LIST_MAX_ITEMS,
            ),
          ),
        setQty,
        toggleChecked,
        clear,
      }}
    >
      {children}
    </ShoppingListContext.Provider>
  );
};
