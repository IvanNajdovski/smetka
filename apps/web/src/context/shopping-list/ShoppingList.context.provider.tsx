'use client';

import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { IListPreferences, ILandingDepartmentRef, ISavedShoppingList } from '@smetka/shared-types';

import {
  createShoppingList,
  deleteShoppingList,
  shareShoppingList,
  getShoppingLists,
} from '@/api/services/shopping-lists/shopping-lists.service';
import { clampQty } from '@smetka/api-client';
import { apiClient } from '@/api/api-client';
import { followListMerges } from './list-merges';
import { clearGuestFavourites, readGuestFavourites } from '@/hooks/use-guest-favourites/use-guest-favourites.hook';
import { useAuth } from '@/context/auth/useAuth.hook';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';
import { AnalyticsServices } from '@/utils/services/analytics.services';
import { LocalStorageService } from '@/utils/services/local-storage.services';

import { ListSync, type SaveState } from './list-sync';
import { ShoppingListContext } from './ShoppingList.context';
import {
  SHOPPING_LIST_CURRENT_KEY,
  SHOPPING_LIST_MAX_ITEMS,
  SHOPPING_LIST_STORAGE_KEY,
} from './ShoppingList.context.constants';
import { localizeListName, parseShoppingList } from './ShoppingList.context.helpers';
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
  const { isAuthenticated, user, accessToken } = useAuth();
  const queryClient = useQueryClient();
  const userId = isAuthenticated ? user?.id : undefined;

  const [guestItems, setGuestItems] = useState<IShoppingListItem[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  // the account's lists; undefined while signed out or loading
  const [saved, setSaved] = useState<ISavedShoppingList[] | undefined>();
  const [currentListId, setCurrentListId] = useState<string | undefined>();
  // a failed load shows an error with Retry; each retry bumps the attempt
  const [isLoadFailed, setIsLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const sync = useRef<ListSync | undefined>(undefined);
  const guest = useRef<IShoppingListItem[]>([]);
  const [owner, setOwner] = useState<string>();
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [conflictId, setConflictId] = useState<string>();
  const [undo, setUndo] = useState<{ scope: string; removed: IShoppingListItem[] }>();
  const defaultName = t('defaultListName');

  useEffect(() => {
    guest.current = parseShoppingList(LocalStorageService.get(SHOPPING_LIST_STORAGE_KEY));
    setGuestItems(guest.current);
    setIsHydrated(true);
    const onStorage = (e: StorageEvent) => {
      if (e.key === SHOPPING_LIST_STORAGE_KEY) {
        guest.current = parseShoppingList(e.newValue ?? undefined);
        setGuestItems(guest.current);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const guestIds = guestItems.map((item) => item.id).join(',');
  // Also refresh browser-only lists after returning from offline use.
  useEffect(() => {
    if (accessToken || !guestIds) return;
    let active = true;
    const refresh = async () => {
      try {
        const moves = await apiClient.listProducts(guestIds.split(','));
        if (!active || guest.current.map((item) => item.id).join(',') !== guestIds || !moves.length) return;
        const next = followListMerges(guest.current, moves);
        if (next === guest.current) return;
        guest.current = next;
        setGuestItems(next);
        LocalStorageService.set(SHOPPING_LIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Offline or older API. The original snapshots remain usable.
      }
    };
    void refresh();
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [accessToken, guestIds]);

  const flush = useCallback(() => sync.current?.flush(), []);
  const resolveConflict = useCallback((mine: boolean) => sync.current?.resolve(mine), []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!userId || !isHydrated || !active) return;
      // the favourites kept in this browser while logged out are followed on
      // the account (before a first list is started from the favourites)
      const favourites = readGuestFavourites();
      if (favourites.length > 0) {
        try {
          await Promise.all(favourites.map((p) => apiClient.followProduct(p.id)));
          clearGuestFavourites();
          void queryClient.invalidateQueries({ queryKey: ['watchlist'] });
        } catch {
          // kept here; the next sign-in tries again
        }
      }
      if (!active) return;
      let lists = await getShoppingLists();
      if (!active) return;
      const local = parseShoppingList(LocalStorageService.get(SHOPPING_LIST_STORAGE_KEY));
      if (local.length > 0) {
        const moved = await createShoppingList({ name: defaultName, items: local });
        if (!active) return;
        lists = [moved, ...lists];
        AnalyticsServices.track(AnalyticsEventEnum.ListImport, { items: local.length });
        LocalStorageService.delete(SHOPPING_LIST_STORAGE_KEY);
        guest.current = [];
        setGuestItems([]);
      } else if (!lists.some((l) => !l.tripSources)) {
        lists = [await createShoppingList({ name: defaultName, fromFavourites: true })];
      }
      if (!active) return;
      const remembered = LocalStorageService.get(SHOPPING_LIST_CURRENT_KEY);
      setIsLoadFailed(false);
      setOwner(userId);
      // a trip is never the open list: /shop shows it
      const plain = lists.filter((l) => !l.tripSources);
      setCurrentListId(plain.some((l) => l.id === remembered) ? remembered : plain[0]?.id);
      sync.current = new ListSync(userId, lists, (rows, state, issue) => {
        setSaved(rows);
        setSaveState(state);
        setConflictId(issue);
        setCurrentListId((id) =>
          rows.some((row) => row.id === id && !row.tripSources) ? id : rows.find((row) => !row.tripSources)?.id,
        );
      });
    };
    // Serialize first login across tabs so only one imports the browser list.
    const run = async () => {
      if (!isHydrated) return;
      if (!userId) {
        setIsLoadFailed(false);
        setOwner(undefined);
        setSaved(undefined);
        setCurrentListId(undefined);
        return;
      }
      if (navigator.locks) await navigator.locks.request('smetka.list.import', load);
      else await load();
    };
    void run().catch(() => {
      if (active) setIsLoadFailed(true);
    });
    return () => {
      active = false;
      sync.current?.dispose();
      sync.current = undefined;
    };
  }, [userId, isHydrated, loadAttempt, defaultName, queryClient]);

  const retryLoad = useCallback(() => {
    setIsLoadFailed(false);
    setLoadAttempt((n) => n + 1);
  }, []);

  const isSaved = !!userId && userId === owner && saved !== undefined && currentListId !== undefined;
  const ready = isHydrated && (!accessToken || isSaved);
  const items = useMemo(
    () => (isSaved ? (saved.find((l) => l.id === currentListId)?.items ?? []) : accessToken ? [] : guestItems),
    [isSaved, saved, currentListId, guestItems, accessToken],
  );
  const scope = isSaved ? userId + '/' + currentListId : 'guest';
  useEffect(() => {
    if (!undo) return;
    const timeout = setTimeout(() => setUndo(undefined), 8000);
    return () => clearTimeout(timeout);
  }, [undo]);

  const update = useCallback(
    (change: TChange) => {
      if (!ready) return;
      const current = isSaved ? sync.current?.get(currentListId)?.items : guest.current;
      if (!current) return;
      const next = change(current);
      if (next === current) return;
      const removed = current.filter((row) => !next.some((other) => other.id === row.id));
      if (removed.length) setUndo({ scope, removed });
      if (isSaved) sync.current?.edit(currentListId, { items: next });
      else {
        guest.current = next;
        setGuestItems(next);
        if (next.length === 0) LocalStorageService.delete(SHOPPING_LIST_STORAGE_KEY);
        else LocalStorageService.set(SHOPPING_LIST_STORAGE_KEY, JSON.stringify(next));
      }
    },
    [ready, isSaved, currentListId, scope],
  );

  const undoRemoval = useCallback(() => {
    if (!undo || undo.scope !== scope) return;
    update((current) =>
      [...current, ...undo.removed.filter((row) => !current.some((i) => i.id === row.id))]
        .slice(0, SHOPPING_LIST_MAX_ITEMS)
        .sort((a, b) => a.addedAt - b.addedAt),
    );
    setUndo(undefined);
  }, [scope, undo, update]);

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
    (id: string, qty: number) =>
      update((current) => current.map((i) => (i.id === id ? { ...i, qty: clampQty(qty) } : i))),
    [update],
  );
  const toggleChecked = useCallback(
    (id: string) => update((current) => current.map((i) => (i.id === id ? { ...i, checked: !i.checked } : i))),
    [update],
  );
  const repeatList = useCallback(() => update((current) => current.map((i) => ({ ...i, checked: false }))), [update]);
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
    async (name: string, fromFavourites: boolean, preferences?: IListPreferences) => {
      flush();
      const store = sync.current;
      const list = await createShoppingList({ name, fromFavourites, ...preferences });
      AnalyticsServices.track(AnalyticsEventEnum.ListCreate, { from: fromFavourites ? 'favourites' : 'empty' });
      if (!store || store !== sync.current) throw new Error('Account changed');
      store.upsert(list);
      setCurrentListId(list.id);
      LocalStorageService.set(SHOPPING_LIST_CURRENT_KEY, list.id);
      return list.id;
    },
    [flush],
  );
  const renameList = useCallback(
    (name: string, preferences?: IListPreferences) => {
      const id = currentListId;
      const trimmed = name.trim().slice(0, 60);
      if (!id || !trimmed) return;
      sync.current?.edit(id, { name: trimmed, ...preferences });
    },
    [currentListId],
  );
  const setShared = useCallback(async (id: string, isShared: boolean) => {
    const store = sync.current;
    const list = await shareShoppingList(id, isShared);
    AnalyticsServices.track(AnalyticsEventEnum.ListShare, { on: isShared });
    if (!store || store !== sync.current) throw new Error('Account changed');
    store.upsert(list);
    return list.shareToken;
  }, []);
  const importList = useCallback(
    async (name: string, lines: IShoppingListItem[], preferences?: IListPreferences) => {
      flush();
      const now = Date.now();
      const store = sync.current;
      const list = await createShoppingList({
        name: name.trim().slice(0, 60),
        ...preferences,
        items: lines.map((l, i) => ({ ...l, checked: false, addedAt: now + i })),
      });
      AnalyticsServices.track(AnalyticsEventEnum.ListCreate, { from: 'copy' });
      if (!store || store !== sync.current) throw new Error('Account changed');
      store.upsert(list);
      setCurrentListId(list.id);
      LocalStorageService.set(SHOPPING_LIST_CURRENT_KEY, list.id);
      return list.id;
    },
    [flush],
  );
  // the open list, or another (the Lists page's cards)
  const deleteList = useCallback(
    async (listId?: string) => {
      const id = listId ?? currentListId;
      if (!id || !saved) return undefined;
      const store = sync.current;
      if (!store) return undefined;
      await deleteShoppingList(id);
      AnalyticsServices.track(AnalyticsEventEnum.ListDelete);
      if (sync.current !== store) return undefined;
      let rest = store.remove(id).filter((l) => !l.tripSources);
      if (rest.length === 0) {
        const list = await createShoppingList({ name: defaultName });
        if (sync.current !== store) return undefined;
        store.upsert(list);
        rest = [list];
      }
      const open = id === currentListId ? rest[0].id : currentListId;
      setCurrentListId(open);
      if (open) LocalStorageService.set(SHOPPING_LIST_CURRENT_KEY, open);
      return open;
    },
    [currentListId, saved, defaultName],
  );

  // the trip under way (/shop): the newest unfinished one
  const activeTrip = useMemo(
    () =>
      isSaved
        ? saved
            .filter((l) => l.tripSources && !l.archived)
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
        : undefined,
    [isSaved, saved],
  );

  const value = useMemo<IShoppingListContextValue>(() => {
    const ids = new Set(items.map((i) => i.id));
    return {
      items,
      isHydrated: ready,
      saveState: isSaved ? saveState : 'saved',
      retrySave: flush,
      resolveConflict,
      conflictId,
      undoRemoval: ready && undo?.scope === scope ? undoRemoval : undefined,
      isSaved,
      isLoadFailed: !!userId && isLoadFailed,
      retryLoad,
      lists: (isSaved ? saved : []).filter((l) => !l.tripSources).map((l) => ({
        id: l.id,
        name: localizeListName(l.name, t('defaultListName'), (number) => t('newListName', { number })),
        icon: l.icon,
        accent: l.accent,
        budget: l.budget,
        pinned: l.pinned,
        archived: l.archived,
        tripSources: l.tripSources,
        forKids: l.forKids,
        preferredChainId: l.preferredChainId,
        count: l.items.length,
        items: l.items,
        updatedAt: l.updatedAt,
        ...(l.shareToken ? { shareToken: l.shareToken } : {}),
      })),
      currentListId: isSaved ? currentListId : undefined,
      trip: activeTrip,
      editList: (id, change) => sync.current?.edit(id, change),
      organize: async (input) => {
        const store = sync.current;
        if (!store || saveState !== 'saved') throw new Error('Saving');
        const changed = await apiClient.organizeLists(input);
        if (store !== sync.current) throw new Error('Account changed');
        store.applyOrganizer(changed);
        return changed[0].id;
      },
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
      repeatList,
      clearChecked,
      clear,
      rememberDepartments,
    };
  }, [
    items,
    activeTrip,
    userId,
    ready,
    saveState,
    flush,
    resolveConflict,
    conflictId,
    undo,
    scope,
    undoRemoval,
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
    repeatList,
    clearChecked,
    clear,
    rememberDepartments,
    t,
  ]);

  return <ShoppingListContext.Provider value={value}>{children}</ShoppingListContext.Provider>;
};
