import { apiClient as listApi } from '@/api/api-client';
import type { IListPreferences, ISavedShoppingList } from '@smetka/shared-types';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { useTranslations } from 'use-intl';

import {
  createShoppingList,
  deleteShoppingList,
  getShoppingLists,
  shareShoppingList,
  updateShoppingList,
} from '@/api/services/shopping-lists/shopping-lists.service';
import { useAuth } from '@/context/auth/useAuth.hook';
import { moveGuestFavourites } from '@/hooks/use-guest-favourites/use-guest-favourites.hook';
import { useLocale } from '@/context/locale/useLocale.hook';
import { SHOPPING_LIST_CURRENT_STORAGE_KEY, SHOPPING_LIST_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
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
  acknowledgeUnsaved,
  addItem,
  localizeListName,
  parseStoredItems,
  removeItem,
  restoreUnsaved,
  setItemQty,
  toggleItemChecked,
} from './ShoppingList.context.helpers';
import { laterStamp, saveLatest, type ILatestEdit } from './ShoppingList.context.sync';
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
  const queryClient = useQueryClient();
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
  // one number per sign-in, so an answer for an earlier one is told apart,
  // the same account's included
  const session = useRef(0);
  // each account's updates still unanswered, kept over a sign-out
  const inFlight = useRef(new Map<string, Set<Promise<unknown>>>());
  // reads and writes of the unsaved edits, in order
  const storing = useRef<Promise<unknown>>(Promise.resolve());
  // each list's updatedAt on the server as last seen: an unsaved edit kept
  // on the phone is put back after a restart only on that version
  const serverStamp = useRef(new Map<string, string>());
  // trip budgets being written
  const budgetEdits = useRef(new Map<string, ILatestEdit<number | null>>());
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
    storing.current = storing.current.then(async () => {
      if (entries.length) await StorageServices.set(key, Object.fromEntries(entries));
      else await StorageServices.delete(key);
    });
  }, []);

  // every update of a list. Answered after a sign-out, it still moves the
  // version of that account's edits kept on the phone: they were made on top
  // of it, and would look like a conflict at the next sign-in
  const sendUpdate = useCallback((id: string, patch: Parameters<typeof updateShoppingList>[1], lines?: IShoppingListItem[]) => {
    const account = loadedFor.current;
    const owner = session.current;
    const request = updateShoppingList(id, patch).then(async (row) => {
      if (account && session.current !== owner) {
        const key = SHOPPING_LIST_UNSAVED_STORAGE_PREFIX + account;
        storing.current = storing.current.then(async () => {
          const next = acknowledgeUnsaved(await StorageServices.get<unknown>(key), row, lines);
          if (Object.keys(next).length) await StorageServices.set(key, next);
          else await StorageServices.delete(key);
        });
        await storing.current;
      }
      return row;
    });
    if (account) {
      const requests = inFlight.current.get(account) ?? new Set();
      inFlight.current.set(account, requests.add(request));
      const forget = () => void requests.delete(request);
      request.then(forget, forget);
    }
    return request;
  }, []);

  // every answer that carries a list goes through here: an edit kept on the
  // phone must name the version it was made on, or a restart drops it
  const stamp = useCallback(
    (row: { id: string; updatedAt: string }) => {
      serverStamp.current.set(row.id, laterStamp(serverStamp.current.get(row.id), row.updatedAt));
      if (unsaved.current.has(row.id)) persistUnsaved();
    },
    [persistUnsaved],
  );

  // the answer to a rename or a budget: its lines too, unless this phone has
  // newer ones, so the new version never hides another device's edit
  const acceptRow = useCallback(
    (row: ISavedShoppingList) => {
      const known = serverStamp.current.get(row.id);
      stamp(row);
      // an answer overtaken by a newer save's: its lines are the old ones
      if (known && row.updatedAt < known) return;
      if (pending.current.has(row.id) || unsaved.current.has(row.id)) return;
      const { items: lines } = toSavedList(row);
      setSaved((lists) => lists?.map((list) => (list.id === row.id ? { ...list, items: lines } : list)));
    },
    [stamp],
  );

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
      const owner = session.current;
      for (const [id, items] of writes) {
        unsaved.current.set(id, items);
        const previous = saving.current.get(id) ?? Promise.resolve();
        const write = previous
          .then(() => {
            // queued behind another write when the account signed out
            if (session.current !== owner) throw new Error('Account changed');
            return sendUpdate(id, { items }, items);
          })
          .then((row) => {
            if (session.current !== owner) return;
            if (unsaved.current.get(id) === items) unsaved.current.delete(id);
            stamp(row);
          })
          .catch(() => {
            if (session.current !== owner) return;
            clearTimeout(retryTimer.current);
            retryTimer.current = setTimeout(() => flushNow(true), SHOPPING_LIST_RETRY_MS);
          })
          .finally(() => {
            if (saving.current.get(id) === write) saving.current.delete(id);
            if (session.current !== owner) return;
            persistUnsaved();
            if (saving.current.size === 0) setSaveState(unsaved.current.size ? 'failed' : 'saved');
          });
        saving.current.set(id, write);
      }
      persistUnsaved();
    },
    [persistUnsaved, stamp, sendUpdate],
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
        const owner = session.current;
        void saveLatest({
          running: budgetEdits.current,
          id,
          value: budget,
          confirmed: saved?.find((list) => list.id === id)?.budget ?? null,
          write: async (value) => {
            const row = await sendUpdate(id, { budget: value });
            if (session.current === owner) acceptRow(row);
          },
          onFailed: (confirmed) => {
            setSaved((lists) => lists?.map((list) => (list.id === id ? { ...list, budget: confirmed } : list)));
            Alert.alert(t('budgetNotSaved'));
          },
          isActive: () => session.current === owner,
        });
      }
    },
    [writeList, saved, acceptRow, sendUpdate, t],
  );

  const importList = useCallback(async (name: string, lines: IShoppingListItem[]) => {
    const list = toSavedList(await createShoppingList({ name: name.trim().slice(0, 60), items: lines }));
    stamp(list);
    setSaved((lists) => [list, ...(lists ?? [])]);
    return list.id;
  }, [stamp]);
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
      stamp(list);
      setSaved((lists) => [list, ...(lists ?? [])]);
      setCurrentListId(list.id);
      rememberCurrent(list.id);
    },
    [flush, stamp],
  );

  const renameList = useCallback(
    async (name: string, preferences?: IListPreferences) => {
      const id = currentListId;
      const trimmed = name.trim().slice(0, 60);
      if (!id || !trimmed) return;
      const owner = session.current;
      const row = await sendUpdate(id, { name: trimmed, ...preferences });
      if (session.current !== owner) return;
      acceptRow(row);
      setSaved((lists) => lists?.map((list) => (list.id === id ? { ...list, name: trimmed, ...preferences } : list)));
    },
    [currentListId, acceptRow, sendUpdate],
  );

  const deleteList = useCallback(
    async (target?: string) => {
      const id = target ?? currentListId;
      if (!id || !saved) return;
      const owner = session.current;
      let next = saved.find((list) => list.id !== id && !list.tripSources)?.id;
      if (!next) {
        // the last list: its replacement comes first, so a failure at either
        // step leaves a list on the account to open
        const replacement = toSavedList(await createShoppingList({ name: newListName }));
        if (session.current !== owner) return;
        stamp(replacement);
        setSaved((lists) => [replacement, ...(lists ?? [])]);
        next = replacement.id;
      }
      await deleteShoppingList(id).catch((error: unknown) => {
        // already gone (another device, or an answer that got lost)
        if (!ErrorHelpers.isMissing(error)) throw error;
      });
      if (session.current !== owner) return;
      // only now: after a failed delete its edits are still to be sent
      pending.current.delete(id);
      unsaved.current.delete(id);
      persistUnsaved();
      if (saving.current.size === 0) setSaveState(unsaved.current.size ? 'failed' : 'saved');
      setSaved((lists) => lists?.filter((list) => list.id !== id));
      if (id !== currentListId) return;
      setCurrentListId(next);
      rememberCurrent(next);
    },
    [currentListId, saved, newListName, stamp, persistUnsaved],
  );

  // the phone's list, read once
  useEffect(() => {
    void StorageServices.get<unknown>(SHOPPING_LIST_STORAGE_KEY)
      .then((stored) => setGuestItems(parseStoredItems(stored)))
      .finally(() => setIsHydrated(true));
  }, []);

  // the phone's favourites (signed out) become followed products; what fails
  // is tried again on the next load or return to the app
  const moveFavourites = useCallback(
    async (id: string, isStale: () => boolean) => {
      const moved = await moveGuestFavourites(id, (productId) => listApi.followProduct(productId), isStale);
      if (moved > 0 && !isStale()) void queryClient.invalidateQueries({ queryKey: ['watchlist'] });
    },
    [queryClient],
  );

  // signed in: load the account's lists, moving the phone's list in first
  useEffect(() => {
    if (!userId || !isHydrated) {
      loadedFor.current = undefined;
      // edits not sent yet wait on the phone for this account's next sign-in
      clearTimeout(timer.current);
      for (const [id, lines] of pending.current) unsaved.current.set(id, lines);
      pending.current.clear();
      persistUnsaved();
      unsaved.current.clear();
      budgetEdits.current.clear();
      saving.current.clear();
      unsavedKey.current = undefined;
      serverStamp.current.clear();
      clearTimeout(retryTimer.current);
      // signed out: back to the phone's list (as apps/web)
      setSaveState('saved');
      setIsLoadFailed(false);
      setSaved(undefined);
      setCurrentListId(undefined);
      return;
    }
    if (loadedFor.current === userId) return;
    loadedFor.current = userId;
    // set when the account signs out: the rest of the load would write into
    // whichever account is signed in by then
    let isStale = false;
    (async () => {
      // this account's updates from before a sign-out, answered first: they
      // settle which version its unsaved edits stand on
      await Promise.allSettled(inFlight.current.get(userId) ?? []);
      if (isStale) return;
      let lists = (await getShoppingLists()).map(toSavedList);
      if (isStale) return;
      await moveFavourites(userId, () => isStale);
      const local = parseStoredItems(await StorageServices.get<unknown>(SHOPPING_LIST_STORAGE_KEY));
      if (isStale) return;
      if (local.length > 0) {
        lists = [toSavedList(await createShoppingList({ name: newListName, items: local })), ...lists];
        if (isStale) return;
        await StorageServices.delete(SHOPPING_LIST_STORAGE_KEY);
        setGuestItems([]);
      } else if (!lists.some((list) => !list.tripSources)) {
        lists = [toSavedList(await createShoppingList({ name: newListName, fromFavourites: true })), ...lists];
      }
      if (isStale) return;
      const remembered = await StorageServices.get<string>(SHOPPING_LIST_CURRENT_STORAGE_KEY);
      if (isStale) return;
      // edits the account didn't get before the app closed, put back
      const key = SHOPPING_LIST_UNSAVED_STORAGE_PREFIX + userId;
      await storing.current;
      const back = restoreUnsaved(lists, await StorageServices.get<unknown>(key));
      if (isStale) return;
      // only once they're read: a sign-out before that would clear them
      unsavedKey.current = key;
      lists.forEach(stamp);
      lists = back.lists;
      for (const [id, lines] of back.restored) pending.current.set(id, lines);
      // a trip is never the open list: the Shopping screen shows it
      const plain = lists.filter((list) => !list.tripSources);
      setSaved(lists);
      if (back.restored.size) flush();
      else void StorageServices.delete(key);
      setCurrentListId(plain.some((list) => list.id === remembered) ? (remembered ?? undefined) : plain[0]?.id);
    })().catch(() => {
      if (isStale) return;
      loadedFor.current = undefined;
      setIsLoadFailed(true);
    });
    return () => {
      isStale = true;
      session.current += 1;
      loadedFor.current = undefined;
    };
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
      void moveFavourites(userId, () => loadedFor.current !== userId);
      // back in the foreground: send what didn't get through first
      if (unsaved.current.size) return flush(true);
      if (pending.current.size || budgetEdits.current.size) return;
      void getShoppingLists()
        .then((rows) => {
          if (!active || !rows.length || loadedFor.current !== userId) return;
          if (pending.current.size || unsaved.current.size || budgetEdits.current.size) return;
          const next = rows.map(toSavedList);
          next.forEach(stamp);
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
  }, [currentListId, isSaved, saved, userId, flush, stamp, moveFavourites]);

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
          changed.forEach(stamp);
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
