import { apiClient as listApi } from '@/api/api-client';
import type { IListPreferences, ISavedShoppingList } from '@smetka/shared-types';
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
import { clearGuestFavourites, readGuestFavourites } from '@/hooks/use-guest-favourites/use-guest-favourites.hook';
import { useLocale } from '@/context/locale/useLocale.hook';
import { SHOPPING_LIST_CURRENT_STORAGE_KEY, SHOPPING_LIST_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { StorageServices } from '@/utils/services/storage.services';

import { ShoppingListContext } from './ShoppingList.context';
import {
  SHOPPING_LIST_DEFAULT_NAME_BY_LOCALE,
  SHOPPING_LIST_MAX_ITEMS,
  SHOPPING_LIST_RETRY_MS,
  SHOPPING_LIST_SAVE_DELAY_MS,
  SHOPPING_LIST_UNSAVED_STORAGE_PREFIX,
} from './ShoppingList.context.constants';
import {
  addItem,
  localizeListName,
  parseStoredItems,
  removeItem,
  restoreUnsaved,
  setItemQty,
  toggleItemChecked,
} from './ShoppingList.context.helpers';
import type {
  IShoppingListItem,
  IShoppingListProviderProps,
  TListSaveState,
  TShoppingListProduct,
} from './ShoppingList.context.types';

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
  const saving = useRef(new Map<string, Promise<void>>());
  const pending = useRef(new Map<string, IShoppingListItem[]>());
  // Skip a foreground refresh while a local edit is pending or unsaved.
  const unsaved = useRef(new Map<string, IShoppingListItem[]>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // the user whose lists are loaded (or loading): once per sign-in
  const loadedFor = useRef<string | undefined>(undefined);
  // each list's updatedAt on the server as last seen: an unsaved edit kept
  // on the phone is put back after a restart only on that version
  const serverStamp = useRef(new Map<string, string>());
  const unsavedKey = useRef<string | undefined>(undefined);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [saveState, setSaveState] = useState<TListSaveState>('saved');

  // shown for any list still named a default; created lists get the stored name
  const defaultName = t('defaultListName');
  const newListName = SHOPPING_LIST_DEFAULT_NAME_BY_LOCALE[locale] ?? SHOPPING_LIST_DEFAULT_NAME_BY_LOCALE.mk;

  // what the account hasn't got yet, kept on the phone (per account) so a
  // restart or a dead battery in the store loses nothing
  const persistUnsaved = useCallback(() => {
    const key = unsavedKey.current;
    if (!key) return;
    const entries = [...unsaved.current].flatMap(([id, items]) => {
      const base = serverStamp.current.get(id);
      return base ? [[id, { items, base }] as const] : [];
    });
    if (entries.length) void StorageServices.set(key, Object.fromEntries(entries));
    else void StorageServices.delete(key);
  }, []);

  // writes every list edited since the last save; `requeue` sends the
  // unsaved ones again (a retry). A failed write is retried every 15 s.
  const flush = useCallback(
    function flushNow(requeue = false) {
      clearTimeout(timer.current);
      clearTimeout(retryTimer.current);
      if (requeue === true)
        for (const [id, items] of unsaved.current)
          if (!saving.current.has(id) && !pending.current.has(id)) pending.current.set(id, items);
      const writes = [...pending.current];
      pending.current.clear();
      if (writes.length === 0) return;
      setSaveState('saving');
      for (const [id, items] of writes) {
        unsaved.current.set(id, items);
        const previous = saving.current.get(id) ?? Promise.resolve();
        const write = previous
          .then(() => updateShoppingList(id, { items }))
          .then((row) => {
            serverStamp.current.set(id, row.updatedAt);
            if (unsaved.current.get(id) === items) unsaved.current.delete(id);
          })
          .catch(() => {
            clearTimeout(retryTimer.current);
            retryTimer.current = setTimeout(() => flushNow(true), SHOPPING_LIST_RETRY_MS);
          })
          .finally(() => {
            if (saving.current.get(id) === write) saving.current.delete(id);
            persistUnsaved();
            if (saving.current.size === 0) setSaveState(unsaved.current.size ? 'failed' : 'saved');
          });
        saving.current.set(id, write);
      }
      persistUnsaved();
    },
    [persistUnsaved],
  );

  const rememberCurrent = (id: string) => void StorageServices.set(SHOPPING_LIST_CURRENT_STORAGE_KEY, id);

  const isSaved = saved !== undefined && currentListId !== undefined;
  const items = useMemo(
    () => (isSaved ? (saved.find((list) => list.id === currentListId)?.items ?? []) : guestItems),
    [isSaved, saved, currentListId, guestItems],
  );
  const ids = useMemo(() => new Set(items.map((item) => item.id)), [items]);

  // one of the account's lists (the open one or the trip): shown at once,
  // written whole after the last edit
  const writeList = useCallback(
    (id: string, change: TChange) =>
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
      ),
    [flush],
  );

  // every change goes through here: state and the phone (or the account) together
  const update = useCallback(
    (change: TChange) => {
      if (isSaved) {
        writeList(currentListId, change);
        return;
      }
      setGuestItems((current) => {
        const next = change(current);
        if (next !== current) void StorageServices.set(SHOPPING_LIST_STORAGE_KEY, next);
        return next;
      });
    },
    [isSaved, currentListId, writeList],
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
  const clearChecked = useCallback(() => update((c) => c.filter((item) => !item.checked)), [update]);

  const editList = useCallback(
    (id: string, patch: { items?: IShoppingListItem[]; budget?: number | null }) => {
      const { items: lines, budget } = patch;
      if (lines) writeList(id, () => lines);
      if (budget !== undefined) {
        setSaved((lists) => lists?.map((list) => (list.id === id ? { ...list, budget } : list)));
        void updateShoppingList(id, { budget })
          .then((row) => serverStamp.current.set(id, row.updatedAt))
          .catch(() => undefined);
      }
    },
    [writeList],
  );

  const importList = useCallback(async (name: string, lines: IShoppingListItem[]) => {
    const list = toSavedList(await createShoppingList({ name: name.trim().slice(0, 60), items: lines }));
    serverStamp.current.set(list.id, list.updatedAt);
    setSaved((lists) => [list, ...(lists ?? [])]);
    return list.id;
  }, []);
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
    async (name: string, fromFavourites: boolean, preferences?: IListPreferences) => {
      flush();
      const list = toSavedList(await createShoppingList({ name, fromFavourites, ...preferences }));
      serverStamp.current.set(list.id, list.updatedAt);
      setSaved((lists) => [list, ...(lists ?? [])]);
      setCurrentListId(list.id);
      rememberCurrent(list.id);
    },
    [flush],
  );

  const renameList = useCallback(
    async (name: string, preferences?: IListPreferences) => {
      const id = currentListId;
      const trimmed = name.trim().slice(0, 60);
      if (!id || !trimmed) return;
      await updateShoppingList(id, { name: trimmed, ...preferences });
      setSaved((lists) => lists?.map((list) => (list.id === id ? { ...list, name: trimmed, ...preferences } : list)));
    },
    [currentListId],
  );

  const deleteList = useCallback(
    async (target?: string) => {
      const id = target ?? currentListId;
      if (!id || !saved) return;
      pending.current.delete(id);
      unsaved.current.delete(id);
      await deleteShoppingList(id);
      let rest = saved.filter((list) => list.id !== id);
      if (!rest.some((list) => !list.tripSources))
        rest = [toSavedList(await createShoppingList({ name: newListName })), ...rest];
      setSaved(rest);
      if (id !== currentListId) return;
      const next = rest.find((list) => !list.tripSources)!.id;
      setCurrentListId(next);
      rememberCurrent(next);
    },
    [currentListId, saved, newListName],
  );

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
      unsaved.current.clear();
      unsavedKey.current = undefined;
      serverStamp.current.clear();
      clearTimeout(retryTimer.current);
      // signed out: back to the phone's list (as apps/web)
      setSaveState('saved');
      setSaved(undefined);
      setCurrentListId(undefined);
      return;
    }
    if (loadedFor.current === userId) return;
    loadedFor.current = userId;
    (async () => {
      let lists = (await getShoppingLists()).map(toSavedList);
      // the phone's favourites (signed out) become followed products
      const favourites = await readGuestFavourites();
      if (favourites.length > 0) {
        await Promise.all(favourites.map((p) => listApi.followProduct(p.id).catch(() => undefined)));
        clearGuestFavourites();
      }
      const local = parseStoredItems(await StorageServices.get<unknown>(SHOPPING_LIST_STORAGE_KEY));
      if (local.length > 0) {
        lists = [toSavedList(await createShoppingList({ name: newListName, items: local })), ...lists];
        await StorageServices.delete(SHOPPING_LIST_STORAGE_KEY);
        setGuestItems([]);
      } else if (!lists.some((list) => !list.tripSources)) {
        lists = [toSavedList(await createShoppingList({ name: newListName, fromFavourites: true })), ...lists];
      }
      if (loadedFor.current !== userId) return;
      const remembered = await StorageServices.get<string>(SHOPPING_LIST_CURRENT_STORAGE_KEY);
      // edits the account didn't get before the app closed, put back
      unsavedKey.current = SHOPPING_LIST_UNSAVED_STORAGE_PREFIX + userId;
      lists.forEach((list) => serverStamp.current.set(list.id, list.updatedAt));
      const back = restoreUnsaved(lists, await StorageServices.get<unknown>(unsavedKey.current));
      if (loadedFor.current !== userId) return;
      lists = back.lists;
      for (const [id, lines] of back.restored) pending.current.set(id, lines);
      // a trip is never the open list: the Shopping screen shows it
      const plain = lists.filter((list) => !list.tripSources);
      setSaved(lists);
      if (back.restored.size) flush();
      else void StorageServices.delete(unsavedKey.current);
      setCurrentListId(plain.some((list) => list.id === remembered) ? (remembered ?? undefined) : plain[0]?.id);
    })().catch(() => {
      loadedFor.current = undefined;
      setIsLoadFailed(true);
    });
    // newListName follows the language; a language change doesn't reload
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, isHydrated, loadAttempt]);

  // Pick up lists created or edited on the website when returning to the app.
  // Cancel the read if the user switches lists, edits locally or signs out.
  useEffect(() => {
    if (!isSaved || !userId) return;
    let active = true;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      // back in the foreground: send what didn't get through first
      if (unsaved.current.size) return flush(true);
      if (pending.current.size) return;
      void getShoppingLists()
        .then((rows) => {
          if (!active || !rows.length || pending.current.size || unsaved.current.size || loadedFor.current !== userId)
            return;
          const next = rows.map(toSavedList);
          next.forEach((row) => serverStamp.current.set(row.id, row.updatedAt));
          setSaved(next);
          const plain = next.filter((row) => !row.tripSources);
          if (plain.length && !plain.some((row) => row.id === currentListId)) {
            setCurrentListId(plain[0].id);
            rememberCurrent(plain[0].id);
          }
        })
        .catch(() => undefined);
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [currentListId, isSaved, saved, userId, flush]);

  // Flush pending writes on background and unmount.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flush();
    });
    return () => {
      subscription.remove();
      flush();
    };
  }, [flush]);

  const summarize = useCallback(
    (list: ISavedList) => ({
        id: list.id,
        name: localizeListName(list.name, defaultName, (number) => t('newListName', { number })),
        icon: list.icon,
        accent: list.accent,
        budget: list.budget,
        pinned: list.pinned,
        archived: list.archived,
        tripSources: list.tripSources,
        items: list.items,
        forKids: list.forKids,
        preferredChainId: list.preferredChainId,
        count: list.items.length,
        remaining: list.items.filter((line) => !line.checked).length,
        shareToken: list.shareToken,
      }),
    [defaultName, t],
  );
  const lists = useMemo(
    () => (saved ?? []).filter((list) => !list.tripSources).map(summarize),
    [saved, summarize],
  );
  // the trip under way: the newest unfinished one
  const trip = useMemo(() => {
    const row = (saved ?? [])
      .filter((list) => list.tripSources && !list.archived)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    return row ? summarize(row) : undefined;
  }, [saved, summarize]);

  return (
    <ShoppingListContext.Provider
      value={{
        items,
        isHydrated,
        isSaved,
        isLoadFailed,
        retryLoad,
        lists,
        trip: isSaved ? trip : undefined,
        saveState,
        editList,
        importList,
        clearChecked,
        currentListId: isSaved ? currentListId : undefined,
        setShared: async (id, enabled) => {
          const { shareToken } = await shareShoppingList(id, enabled);
          setSaved((current) => current?.map((list) => (list.id === id ? { ...list, shareToken } : list)));
        },
        organize: async (input) => {
          for (const [id, lines] of unsaved.current) {
            if (!saving.current.has(id) && !pending.current.has(id)) pending.current.set(id, lines);
          }
          flush();
          await Promise.all(saving.current.values());
          if (loadedFor.current !== userId) throw new Error('Account changed');
          if (pending.current.size || unsaved.current.size) throw new Error('Saving');
          const changed = (await listApi.organizeLists(input)).map(toSavedList);
          if (loadedFor.current !== userId) throw new Error('Account changed');
          changed.forEach((row) => serverStamp.current.set(row.id, row.updatedAt));
          setSaved((old) => [...changed, ...(old ?? []).filter((l) => !changed.some((row) => row.id === l.id))]);
          // a trip (started, finished or reopened) never becomes the open list
          if (!changed[0].tripSources) switchList(changed[0].id);
          return changed[0].id;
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
