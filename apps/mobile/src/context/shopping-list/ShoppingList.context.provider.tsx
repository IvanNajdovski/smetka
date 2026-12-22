import { apiClient as listApi } from '@/api/api-client';
import { ApiError } from '@smetka/api-client';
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
import {
  SHOPPING_LIST_CURRENT_STORAGE_KEY,
  SHOPPING_LIST_STORAGE_KEY,
  SHOPPING_LISTS_COPY_STORAGE_KEY,
} from '@/utils/constants/storage.constants';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { StorageServices } from '@/utils/services/storage.services';

import { ShoppingListContext } from './ShoppingList.context';
import {
  SHOPPING_LIST_COPY_DELAY_MS,
  SHOPPING_LIST_DEFAULT_NAME_BY_LOCALE,
  SHOPPING_LIST_MAX_ITEMS,
  SHOPPING_LIST_RETRY_MS,
  SHOPPING_LIST_SAVE_DELAY_MS,
  SHOPPING_LIST_UNSAVED_STORAGE_PREFIX,
} from './ShoppingList.context.constants';
import {
  addItem,
  isSameLines,
  localizeListName,
  mergeLines,
  parseStoredItems,
  removeItem,
  restoreUnsaved,
  setItemQty,
  toggleItemChecked,
  type IServerLines,
} from './ShoppingList.context.helpers';
import { saveLatest, type ILatestEdit } from './ShoppingList.context.sync';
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
  // the same, up to date between renders: answers and edits build on it
  const rows = useRef<ISavedList[] | undefined>(undefined);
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
  // reads and writes of the unsaved edits, in order
  const storing = useRef<Promise<unknown>>(Promise.resolve());
  // each list as the server last answered it: what an unsaved edit was made
  // on, sent with it so a change made elsewhere is merged, not overwritten
  const server = useRef(new Map<string, IServerLines>());
  // trip budgets being written
  const budgetEdits = useRef(new Map<string, ILatestEdit<number | null>>());
  const unsavedKey = useRef<string | undefined>(undefined);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [saveState, setSaveState] = useState<TListSaveState>('saved');
  // the lists with edits not on the account yet; the others are saved
  const [unsent, setUnsent] = useState<ReadonlyMap<string, TListSaveState>>(new Map());

  // shown for any list still named a default; created lists get the stored name
  const defaultName = t('defaultListName');
  const newListName = SHOPPING_LIST_DEFAULT_NAME_BY_LOCALE[locale] ?? SHOPPING_LIST_DEFAULT_NAME_BY_LOCALE.mk;

  const changeSaved = useCallback((change: (lists: ISavedList[] | undefined) => ISavedList[] | undefined) => {
    rows.current = change(rows.current);
    setSaved(rows.current);
  }, []);

  // what the account hasn't got yet, kept on the phone (per account) so a
  // restart or a dead battery in the store loses nothing
  const persistUnsaved = useCallback(() => {
    const key = unsavedKey.current;
    if (!key) return;
    const entries = [...unsaved.current].flatMap(([id, items]) => {
      const base = server.current.get(id);
      return base ? [[id, { items, base: base.updatedAt, baseItems: base.items }] as const] : [];
    });
    storing.current = storing.current.then(async () => {
      if (entries.length) await StorageServices.set(key, Object.fromEntries(entries));
      else await StorageServices.delete(key);
    });
  }, []);

  // the account's lists as the server last had them, kept on the phone so
  // they open without a connection; unsent edits are in persistUnsaved's
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const keepCopy = useCallback(() => {
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => {
      const owner = loadedFor.current;
      if (!owner || !rows.current) return;
      const lists = rows.current.map((list) => ({ ...list, ...server.current.get(list.id) }));
      void StorageServices.set(SHOPPING_LISTS_COPY_STORAGE_KEY, { userId: owner, lists });
    }, SHOPPING_LIST_COPY_DELAY_MS);
  }, []);
  useEffect(() => {
    if (saved) keepCopy();
  }, [saved, keepCopy]);

  /** the server's lines of a list; false when a newer answer came first */
  const learn = useCallback((row: IServerLines & { id: string }) => {
    const known = server.current.get(row.id);
    if (known && row.updatedAt < known.updatedAt) return false;
    server.current.set(row.id, { updatedAt: row.updatedAt, items: row.items });
    return true;
  }, []);

  // a list as the server has it now (a rename's or a budget's answer, or
  // after a conflict): its lines are shown, with this phone's unsent edit
  // replayed on them and saved again
  const acceptRow = useCallback(
    (row: ISavedShoppingList) => {
      const list = toSavedList(row);
      const base = server.current.get(list.id)?.items ?? list.items;
      if (!learn(list)) return;
      const mine = rows.current?.find((l) => l.id === list.id)?.items;
      const isEdited = pending.current.has(list.id) || unsaved.current.has(list.id);
      const next = mine && isEdited ? mergeLines(list.items, base, mine) : list.items;
      changeSaved((lists) => lists?.map((l) => (l.id === list.id ? { ...l, items: next } : l)));
      if (!isEdited) return;
      pending.current.delete(list.id);
      unsaved.current.delete(list.id);
      if (!isSameLines(next, list.items)) {
        pending.current.set(list.id, next);
        unsaved.current.set(list.id, next);
      }
      persistUnsaved();
    },
    [learn, changeSaved, persistUnsaved],
  );

  // which lists wait, from what's edited, being sent and left over
  const noteUnsent = useCallback(() => {
    const next = new Map<string, TListSaveState>();
    for (const id of unsaved.current.keys()) next.set(id, 'failed');
    for (const id of [...pending.current.keys(), ...saving.current.keys()]) next.set(id, 'saving');
    setUnsent((was) => (was.size === next.size && [...next].every(([id, state]) => was.get(id) === state) ? was : next));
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
      // once nothing is being written: what failed, whichever list was saved
      // since, is tried again
      const settle = () => {
        noteUnsent();
        if (saving.current.size) return;
        setSaveState(unsaved.current.size ? 'failed' : 'saved');
        clearTimeout(retryTimer.current);
        if (unsaved.current.size) retryTimer.current = setTimeout(() => flushNow(true), SHOPPING_LIST_RETRY_MS);
      };
      const writes = [...pending.current];
      pending.current.clear();
      if (writes.length === 0) {
        settle();
        return;
      }
      setSaveState('saving');
      const owner = session.current;
      for (const [id, items] of writes) {
        unsaved.current.set(id, items);
        const previous = saving.current.get(id) ?? Promise.resolve();
        const write = previous
          .then(async () => {
            // queued behind another write when the account signed out
            if (session.current !== owner) return;
            // edited or merged since: that one goes instead
            if (pending.current.has(id)) return;
            const row = await updateShoppingList(id, {
              items,
              expectedUpdatedAt: server.current.get(id)?.updatedAt,
            });
            if (session.current !== owner) return;
            if (unsaved.current.get(id) === items) unsaved.current.delete(id);
            learn(toSavedList(row));
            keepCopy();
          })
          .catch(async (error: unknown) => {
            if (session.current !== owner) return;
            if (error instanceof ApiError && error.status === 409) {
              const row = (await getShoppingLists()).find((list) => list.id === id);
              if (session.current !== owner) return;
              if (row) return acceptRow(row);
            }
            throw error;
          })
          // still in `unsaved`: settle tries it again
          .catch(() => undefined)
          .finally(() => {
            if (saving.current.get(id) === write) saving.current.delete(id);
            if (session.current !== owner) return;
            persistUnsaved();
            if (pending.current.size) {
              noteUnsent();
              clearTimeout(timer.current);
              timer.current = setTimeout(flushNow, SHOPPING_LIST_SAVE_DELAY_MS);
            } else settle();
          });
        saving.current.set(id, write);
      }
      noteUnsent();
      persistUnsaved();
    },
    [persistUnsaved, noteUnsent, learn, acceptRow, keepCopy],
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
      changeSaved((lists) =>
        lists?.map((list) => {
          if (list.id !== id) return list;
          const next = change(list.items);
          if (next === list.items) return list;
          pending.current.set(id, next);
          // at once, not when the save goes out
          noteUnsent();
          clearTimeout(timer.current);
          timer.current = setTimeout(flush, SHOPPING_LIST_SAVE_DELAY_MS);
          return { ...list, items: next, updatedAt: new Date().toISOString() };
        }),
      ),
    [flush, changeSaved, noteUnsent],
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

  // merged lines go out with the next save
  const acceptAnswer = useCallback(
    (row: ISavedShoppingList) => {
      acceptRow(row);
      if (!pending.current.size) return;
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, SHOPPING_LIST_SAVE_DELAY_MS);
    },
    [acceptRow, flush],
  );

  const editList = useCallback(
    (id: string, patch: { items?: IShoppingListItem[]; budget?: number | null }) => {
      const { items: lines, budget } = patch;
      if (lines) writeList(id, () => lines);
      if (budget !== undefined) {
        const previous = rows.current?.find((list) => list.id === id)?.budget ?? null;
        changeSaved((lists) => lists?.map((list) => (list.id === id ? { ...list, budget } : list)));
        const owner = session.current;
        void saveLatest({
          running: budgetEdits.current,
          id,
          value: budget,
          confirmed: previous,
          write: async (value) => {
            const row = await updateShoppingList(id, { budget: value });
            if (session.current === owner) acceptAnswer(row);
          },
          onFailed: (confirmed) => {
            changeSaved((lists) => lists?.map((list) => (list.id === id ? { ...list, budget: confirmed } : list)));
            Alert.alert(t('budgetNotSaved'));
          },
          isActive: () => session.current === owner,
        });
      }
    },
    [writeList, changeSaved, acceptAnswer, t],
  );

  const importList = useCallback(async (name: string, lines: IShoppingListItem[]) => {
    const owner = session.current;
    const list = toSavedList(await createShoppingList({ name: name.trim().slice(0, 60), items: lines }));
    if (session.current !== owner) throw new Error('Account changed');
    learn(list);
    changeSaved((lists) => [list, ...(lists ?? [])]);
    return list.id;
  }, [learn, changeSaved]);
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
      const owner = session.current;
      const list = toSavedList(await createShoppingList({ name, fromFavourites, ...preferences }));
      if (session.current !== owner) throw new Error('Account changed');
      learn(list);
      changeSaved((lists) => [list, ...(lists ?? [])]);
      setCurrentListId(list.id);
      rememberCurrent(list.id);
    },
    [flush, learn, changeSaved],
  );

  const renameList = useCallback(
    async (name: string, preferences?: IListPreferences) => {
      const id = currentListId;
      const trimmed = name.trim().slice(0, 60);
      if (!id || !trimmed) return;
      const owner = session.current;
      const row = await updateShoppingList(id, { name: trimmed, ...preferences });
      if (session.current !== owner) return;
      acceptAnswer(row);
      changeSaved((lists) => lists?.map((list) => (list.id === id ? { ...list, name: trimmed, ...preferences } : list)));
    },
    [currentListId, acceptAnswer, changeSaved],
  );

  const deleteList = useCallback(
    async (target?: string) => {
      const id = target ?? currentListId;
      if (!id || !rows.current) return;
      const owner = session.current;
      let next = rows.current.find((list) => list.id !== id && !list.tripSources)?.id;
      if (!next) {
        // the last list: its replacement comes first, so a failure at either
        // step leaves a list on the account to open
        const replacement = toSavedList(await createShoppingList({ name: newListName }));
        if (session.current !== owner) return;
        learn(replacement);
        changeSaved((lists) => [replacement, ...(lists ?? [])]);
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
      noteUnsent();
      persistUnsaved();
      if (saving.current.size === 0) setSaveState(unsaved.current.size ? 'failed' : 'saved');
      changeSaved((lists) => lists?.filter((list) => list.id !== id));
      if (id !== currentListId) return;
      setCurrentListId(next);
      rememberCurrent(next);
    },
    [noteUnsent, currentListId, newListName, learn, changeSaved, persistUnsaved],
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

  const leaveAccount = useCallback(() => {
    clearTimeout(timer.current);
    clearTimeout(retryTimer.current);
    clearTimeout(copyTimer.current);
    // edits not sent yet wait on the phone for this account's next sign-in
    for (const [id, lines] of pending.current) unsaved.current.set(id, lines);
    persistUnsaved();
    unsavedKey.current = undefined;
    for (const map of [pending, unsaved, saving, server, budgetEdits]) map.current.clear();
    // back to the phone's list (as apps/web)
    setSaveState('saved');
    noteUnsent();
    setIsLoadFailed(false);
    changeSaved(() => undefined);
    setCurrentListId(undefined);
  }, [persistUnsaved, noteUnsent, changeSaved]);

  // the account's answer while the phone's copy is already on screen: unsent
  // edits are replayed on it. `known`: the lists there when it was asked, so
  // one made or deleted meanwhile stays so
  const adoptLists = useCallback(
    (answer: ISavedList[], known: Set<string>) => {
      const mine = new Map((rows.current ?? []).map((list) => [list.id, list]));
      const next = answer
        .filter((list) => mine.has(list.id) || !known.has(list.id))
        .map((list) => {
          const own = mine.get(list.id);
          const base = server.current.get(list.id)?.items ?? list.items;
          if (!learn(list)) return own ?? list;
          if (!own || !(pending.current.has(list.id) || unsaved.current.has(list.id))) return list;
          const items = mergeLines(list.items, base, own.items);
          pending.current.delete(list.id);
          unsaved.current.delete(list.id);
          if (!isSameLines(items, list.items)) {
            pending.current.set(list.id, items);
            unsaved.current.set(list.id, items);
          }
          return { ...list, items };
        });
      const isThere = new Set(next.map((list) => list.id));
      for (const id of known) {
        if (isThere.has(id)) continue;
        pending.current.delete(id);
        unsaved.current.delete(id);
      }
      const made = [...mine.values()].filter((list) => !known.has(list.id) && !isThere.has(list.id));
      const lists = [...made, ...next];
      changeSaved(() => lists);
      const plain = lists.filter((list) => !list.tripSources);
      setCurrentListId((id) => (plain.some((list) => list.id === id) ? id : plain[0]?.id));
      persistUnsaved();
      flush(true);
    },
    [learn, changeSaved, persistUnsaved, flush],
  );

  // signed in: load the account's lists, moving the phone's list in first.
  // What the phone kept of them shows until they come.
  useEffect(() => {
    if (!userId || !isHydrated) return;
    if (loadedFor.current === userId) return;
    loadedFor.current = userId;
    // set when the account signs out: the rest of the load would write into
    // whichever account is signed in by then
    let isStale = false;
    let again: ReturnType<typeof setTimeout> | undefined;
    // edits the account didn't get before the app closed
    const key = SHOPPING_LIST_UNSAVED_STORAGE_PREFIX + userId;

    const show = async (loaded: ISavedList[], isCopy: boolean) => {
      const remembered = await StorageServices.get<string>(SHOPPING_LIST_CURRENT_STORAGE_KEY);
      if (isStale) return;
      // a sign-out just before may still be writing them
      await storing.current;
      if (isStale) return;
      const edits = await StorageServices.get<unknown>(key);
      if (isStale) return;
      // an edit of a list the copy hasn't got would be lost: the account's lists have it
      if (isCopy && Object.keys(edits ?? {}).some((id) => !loaded.some((list) => list.id === id))) return;
      const back = restoreUnsaved(loaded, edits);
      // only once they're read: a sign-out before that would clear them
      unsavedKey.current = key;
      loaded.forEach(learn);
      for (const [id, lines] of back.restored) pending.current.set(id, lines);
      // a trip is never the open list: the Shopping screen shows it
      const plain = back.lists.filter((list) => !list.tripSources);
      changeSaved(() => back.lists);
      if (back.restored.size) flush();
      else void StorageServices.delete(key);
      setCurrentListId(plain.some((list) => list.id === remembered) ? (remembered ?? undefined) : plain[0]?.id);
    };

    const load = async () => {
      const known = new Set(rows.current?.map((list) => list.id));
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
      if (rows.current) adoptLists(lists, known);
      else await show(lists, false);
    };

    const attempt = (): Promise<void> =>
      load().catch(() => {
        if (isStale) return;
        if (rows.current) {
          again = setTimeout(() => void attempt(), SHOPPING_LIST_RETRY_MS);
          return;
        }
        loadedFor.current = undefined;
        setIsLoadFailed(true);
      });

    void (async () => {
      const copy = await StorageServices.get<{ userId: string; lists: ISavedShoppingList[] }>(
        SHOPPING_LISTS_COPY_STORAGE_KEY,
      );
      if (isStale) return;
      if (copy?.userId === userId && copy.lists.some((list) => !list.tripSources))
        await show(copy.lists.map(toSavedList), true);
      if (!isStale) await attempt();
    })();
    // signed out, or another account at once: nothing of this one stays
    return () => {
      isStale = true;
      clearTimeout(again);
      session.current += 1;
      loadedFor.current = undefined;
      leaveAccount();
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
          next.forEach(learn);
          changeSaved(() => next);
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
  }, [currentListId, isSaved, saved, userId, flush, learn, changeSaved, moveFavourites]);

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
        openSaveState: (currentListId && unsent.get(currentListId)) || 'saved',
        editList,
        importList,
        clearChecked,
        currentListId: isSaved ? currentListId : undefined,
        setShared: async (id, enabled) => {
          const { shareToken } = await shareShoppingList(id, enabled);
          changeSaved((current) => current?.map((list) => (list.id === id ? { ...list, shareToken } : list)));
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
          changed.forEach(learn);
          changeSaved((old) => [...changed, ...(old ?? []).filter((l) => !changed.some((row) => row.id === l.id))]);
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
