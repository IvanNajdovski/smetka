import { clampQty, combineLines, finishTicks, snapshot } from '@smetka/api-client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'use-intl';

import { useAuth } from '@/context/auth/useAuth.hook';
import { SHOPPING_LIST_MAX_ITEMS } from '@/context/shopping-list/ShoppingList.context.constants';
import type {
  IShoppingListItem,
  IShoppingListSummary,
  TShoppingListProduct,
} from '@/context/shopping-list/ShoppingList.context.types';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { StorageServices } from '@/utils/services/storage.services';

import { EMPTY_SHOP_DRAFT, SHOP_DRAFT_STORAGE_PREFIX, SHOP_GUEST_BUDGET_STORAGE_KEY } from './use-shop-session.constants';
import { parseShopDraft } from './use-shop-session.helpers';
import type { IShopDraft, IShopSession, IShopSessionSource } from './use-shop-session.types';

// What the Shopping screen shops for, behind one interface whoever the
// shopper is (apps/web's use-shop-session):
// - signed out: the phone's one session (the shopping list context's guest
//   lines), started from the phone's favourites or searched products;
// - signed in, before "Start shopping": a draft kept on the phone (lists
//   picked, products left out or added, quantities, budget);
// - signed in, shopping: the trip, a list row with `tripSources` that the
//   account keeps (so the website picks it up), never shown among the lists.
//   Dropping a list takes its products off the trip, picking one adds them;
//   leaving a product out takes it off the trip only, and Finish ticks what
//   was bought on its lists.
export const useShopSession = (): IShopSession => {
  const t = useTranslations('Shop');
  const list = useShoppingList();
  const { user, isHydrated: isAuthHydrated, accessToken } = useAuth();
  const { trip, lists, editList, organize, deleteList, importList } = list;

  const [draft, setDraft] = useState<IShopDraft>(EMPTY_SHOP_DRAFT);
  const [draftOwner, setDraftOwner] = useState<string>();
  // the trip just finished, kept for Undo
  const [finished, setFinished] = useState<{ trip: IShoppingListSummary; ticked: Record<string, string[]> }>();
  // a guest's products taken off this session, to put back (this visit only)
  const [guestRemoved, setGuestRemoved] = useState<IShoppingListItem[]>([]);
  const [guestBudget, setGuestBudget] = useState<number | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const isGuest = isAuthHydrated && !accessToken;
  const draftKey = user ? SHOP_DRAFT_STORAGE_PREFIX + user.id : undefined;
  const isDraftReady = !!draftKey && draftOwner === draftKey;
  const isReady = list.isHydrated && (isGuest || (list.isSaved && isDraftReady));
  const plainLists = useMemo(() => lists.filter((l) => !l.archived), [lists]);

  // signed in, no trip: the picked lists' lines to buy (a product on two
  // lists once, quantities added up), minus the left-out ones, plus the added
  const draftView = useMemo(() => {
    const picked = plainLists.filter((l) => draft.listIds.includes(l.id));
    const combined = combineLines(picked) as IShoppingListItem[];
    const left = new Set(draft.excluded);
    const items: IShoppingListItem[] = [
      ...combined.filter((i) => !left.has(i.id)).map((i) => ({ ...i, qty: draft.qty[i.id] ?? i.qty })),
      ...draft.extras.filter((e) => !combined.some((i) => i.id === e.id)),
    ];
    return { items, removed: combined.filter((i) => left.has(i.id)) };
  }, [plainLists, draft]);

  // the trip's left-out products: on its lists when it started, not on it now
  const tripRemoved = useMemo(() => {
    if (!trip?.tripSources) return [];
    const onTrip = new Set(trip.items.map((i) => i.id));
    const seen = new Set<string>();
    return trip.tripSources.flatMap((source) =>
      source.lines.flatMap((line) => {
        if (onTrip.has(line.id) || seen.has(line.id)) return [];
        seen.add(line.id);
        const item = lists.find((l) => l.id === source.id)?.items.find((i) => i.id === line.id);
        return item ? [{ ...item, qty: line.qty, checked: false }] : [];
      }),
    );
  }, [trip, lists]);

  const mode = isGuest ? 'guest' : trip ? 'trip' : 'draft';
  const items = mode === 'guest' ? list.items : mode === 'trip' ? trip!.items : draftView.items;
  const removed = mode === 'guest' ? guestRemoved : mode === 'trip' ? tripRemoved : draftView.removed;
  const budget = mode === 'guest' ? guestBudget : mode === 'trip' ? (trip!.budget ?? null) : draft.budget;

  // a trip shows every list too, so one can be dropped or picked while
  // shopping; a list of the trip deleted or archived since stays, picked
  const sources = useMemo<IShopSessionSource[]>(() => {
    if (mode === 'guest') return [];
    const onTrip = mode === 'trip' ? (trip?.tripSources ?? []) : [];
    const gone = onTrip.filter((s) => !plainLists.some((l) => l.id === s.id));
    return [
      ...plainLists.map((l) => ({
        id: l.id,
        name: l.name,
        count: onTrip.find((s) => s.id === l.id)?.lines.length ?? l.items.filter((i) => !i.checked).length,
        isPicked: mode === 'trip' ? onTrip.some((s) => s.id === l.id) : draft.listIds.includes(l.id),
      })),
      ...gone.map((s) => ({
        id: s.id,
        name: lists.find((l) => l.id === s.id)?.name ?? s.name,
        count: s.lines.length,
        isPicked: true,
      })),
    ];
  }, [mode, trip, plainLists, lists, draft.listIds]);

  const changeTrip = useCallback(
    (change: (current: IShoppingListItem[]) => IShoppingListItem[]) => {
      if (trip) editList(trip.id, { items: change(trip.items) });
    },
    [trip, editList],
  );

  const add = (product: TShoppingListProduct) => {
    if (items.some((i) => i.id === product.id) || items.length >= SHOPPING_LIST_MAX_ITEMS) return;
    const line: IShoppingListItem = { ...product, qty: 1, checked: false, addedAt: Date.now() };
    if (mode === 'guest') list.add(product);
    else if (mode === 'trip') changeTrip((current) => [...current, line]);
    else
      setDraft((d) =>
        // a picked list's product left out earlier comes back rather than twice
        draftView.removed.some((i) => i.id === product.id)
          ? { ...d, excluded: d.excluded.filter((id) => id !== product.id) }
          : { ...d, extras: [...d.extras, line] },
      );
  };

  const remove = (id: string) => {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    if (mode === 'guest') {
      setGuestRemoved((r) => [...r.filter((i) => i.id !== id), item]);
      list.remove(id);
    } else if (mode === 'trip') changeTrip((current) => current.filter((i) => i.id !== id));
    else
      setDraft((d) =>
        d.extras.some((e) => e.id === id)
          ? { ...d, extras: d.extras.filter((e) => e.id !== id) }
          : { ...d, excluded: [...d.excluded, id] },
      );
  };

  const restore = (id: string) => {
    const item = removed.find((i) => i.id === id);
    if (!item) return;
    if (mode === 'guest') {
      setGuestRemoved((r) => r.filter((i) => i.id !== id));
      list.add(item);
      if (item.qty !== 1) list.setQty(id, item.qty);
    } else if (mode === 'trip') changeTrip((current) => [...current, { ...item, checked: false }]);
    else setDraft((d) => ({ ...d, excluded: d.excluded.filter((x) => x !== id) }));
  };

  const setQty = (id: string, qty: number) => {
    // − at one takes the product off this trip, as on the list
    if (qty <= 0) return remove(id);
    if (mode === 'guest') list.setQty(id, qty);
    else if (mode === 'trip')
      changeTrip((current) => current.map((i) => (i.id === id ? { ...i, qty: clampQty(qty) } : i)));
    else
      setDraft((d) =>
        d.extras.some((e) => e.id === id)
          ? { ...d, extras: d.extras.map((e) => (e.id === id ? { ...e, qty: clampQty(qty) } : e)) }
          : { ...d, qty: { ...d.qty, [id]: clampQty(qty) } },
      );
  };

  const toggleChecked = (id: string) => {
    if (mode === 'guest') list.toggleChecked(id);
    else if (mode === 'trip')
      changeTrip((current) => current.map((i) => (i.id === id ? { ...i, checked: !i.checked } : i)));
  };

  const toggleSource = async (id: string) => {
    const toggled = (ids: string[]) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
    if (mode === 'draft') setDraft((d) => ({ ...d, listIds: toggled(d.listIds) }));
    if (mode !== 'trip') return true;
    // the trip's lines change with it, in one write on the account
    setIsBusy(true);
    try {
      await organize({
        mode: 'relist',
        sources: [snapshot(trip!)],
        listIds: toggled((trip!.tripSources ?? []).map((s) => s.id)),
      });
      return true;
    } catch {
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  const pickOnly = useCallback(
    (id: string) => setDraft((d) => ({ ...EMPTY_SHOP_DRAFT, budget: d.budget, listIds: [id] })),
    [],
  );

  const setBudget = (value: number | null) => {
    if (mode === 'guest') {
      setGuestBudget(value);
      if (value) void StorageServices.set(SHOP_GUEST_BUDGET_STORAGE_KEY, value);
      else void StorageServices.delete(SHOP_GUEST_BUDGET_STORAGE_KEY);
    } else if (mode === 'trip') editList(trip!.id, { budget: value });
    else setDraft((d) => ({ ...d, budget: value }));
  };

  // signed in: the draft becomes the account's trip
  const start = async () => {
    if (mode !== 'draft') return true;
    if (items.length === 0) return false;
    setIsBusy(true);
    try {
      const picked = plainLists.filter((l) => draft.listIds.includes(l.id));
      const onLists = new Set(picked.flatMap((l) => l.items.filter((i) => !i.checked).map((i) => i.id)));
      await organize({
        mode: 'trip',
        name: t('tripName'),
        sources: picked.map(snapshot),
        quantities: Object.fromEntries(Object.entries(draft.qty).filter(([id]) => onLists.has(id))),
        excluded: draft.excluded.filter((id) => onLists.has(id)),
        extras: draft.extras.map(({ id, qty, checked, name, nameEn, imageUrl, addedAt, department }) => ({
          id,
          qty,
          checked,
          name,
          nameEn,
          imageUrl,
          addedAt,
          department,
        })),
        budget: draft.budget,
      });
      setDraft((d) => ({ ...EMPTY_SHOP_DRAFT, listIds: d.listIds }));
      return true;
    } catch {
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  // what was bought: ticked on its lists (signed in), off the session (guest)
  const finish = async () => {
    if (mode === 'guest') {
      list.clearChecked();
      setGuestRemoved([]);
      // the budget was this trip's
      setGuestBudget(null);
      void StorageServices.delete(SHOP_GUEST_BUDGET_STORAGE_KEY);
      return true;
    }
    if (mode !== 'trip') return true;
    setIsBusy(true);
    try {
      // what finish ticks on the lists, so Undo can untick exactly that
      const ticked = finishTicks(trip!, lists);
      await organize({ mode: 'finish', sources: [snapshot(trip!)] });
      setFinished({ trip: trip!, ticked });
      return true;
    } catch {
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  // a finish's Undo (docs/shopping-flow.md section 5): the trip is back as it
  // was and the lines finish ticked on its lists are unticked
  const undoFinish = async () => {
    if (!finished) return false;
    setIsBusy(true);
    try {
      await organize({ mode: 'reopen', sources: [snapshot(finished.trip)], ticked: finished.ticked });
      setFinished(undefined);
      return true;
    } catch {
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  // signed in: the trip goes and its lists are picked again as a draft
  const startOver = async () => {
    if (mode !== 'trip') return;
    setIsBusy(true);
    try {
      const listIds = (trip!.tripSources ?? []).map((s) => s.id);
      await deleteList(trip!.id);
      setDraft({ ...EMPTY_SHOP_DRAFT, listIds, budget: trip!.budget ?? null });
    } finally {
      setIsBusy(false);
    }
  };

  // an empty start: no list picked, no product, nothing left out; the budget stays
  const clear = async () => {
    if (isBusy) return true;
    if (mode === 'guest') {
      list.clear();
      setGuestRemoved([]);
      return true;
    }
    if (mode === 'draft') {
      setDraft((d) => ({ ...EMPTY_SHOP_DRAFT, budget: d.budget }));
      return true;
    }
    setIsBusy(true);
    try {
      await deleteList(trip!.id);
      setDraft({ ...EMPTY_SHOP_DRAFT, budget: trip!.budget ?? null });
      return true;
    } catch {
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  // ends a trip whose lists changed since it started (Finish refuses then):
  // nothing is ticked on them
  const discard = async () => {
    if (mode !== 'trip') return;
    setIsBusy(true);
    try {
      await deleteList(trip!.id);
      setDraft({ ...EMPTY_SHOP_DRAFT });
    } finally {
      setIsBusy(false);
    }
  };

  // drops this shopping and leaves the lists alone. A guest's lines are their
  // one list: only the ticks go, and what was left out comes back
  const canCancel = mode === 'trip' || items.length > 0;
  const cancel = async () => {
    if (mode === 'trip') return discard();
    if (mode === 'draft') return setDraft({ ...EMPTY_SHOP_DRAFT });
    items.filter((i) => i.checked).forEach((i) => list.toggleChecked(i.id));
    guestRemoved.forEach((i) => {
      list.add(i);
      if (i.qty !== 1) list.setQty(i.id, i.qty);
    });
    setGuestRemoved([]);
    setGuestBudget(null);
    void StorageServices.delete(SHOP_GUEST_BUDGET_STORAGE_KEY);
  };

  const saveAsList = (name: string) => importList(name, items);

  // the draft, per account, read once the account is known and kept on change
  useEffect(() => {
    // after the lists, so a new draft can start from the open one
    if (!draftKey || !list.isSaved) return;
    let active = true;
    void StorageServices.get<unknown>(draftKey).then((stored) => {
      if (!active) return;
      // nothing saved: the list open on the List tab, if any
      setDraft(parseShopDraft(stored) ?? { ...EMPTY_SHOP_DRAFT, listIds: list.currentListId ? [list.currentListId] : [] });
      setDraftOwner(draftKey);
    });
    return () => {
      active = false;
    };
  }, [draftKey, list.isSaved]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (draftKey && draftOwner === draftKey) void StorageServices.set(draftKey, draft);
  }, [draft, draftKey, draftOwner]);
  useEffect(() => {
    if (!isGuest) return;
    let active = true;
    void StorageServices.get<number>(SHOP_GUEST_BUDGET_STORAGE_KEY).then((saved) => {
      if (active) setGuestBudget(Number.isInteger(saved) && (saved as number) > 0 ? (saved as number) : null);
    });
    return () => {
      active = false;
    };
  }, [isGuest]);

  return {
    mode,
    isReady,
    isBusy,
    // edits the account hasn't got yet: Start and Finish wait for them
    isSaving: mode !== 'guest' && list.saveState !== 'saved',
    items,
    removed,
    sources,
    budget,
    add,
    remove,
    restore,
    setQty,
    toggleChecked,
    toggleSource,
    pickOnly,
    setBudget,
    start,
    finish,
    undoFinish,
    canUndoFinish: Boolean(finished),
    forgetFinish: () => setFinished(undefined),
    startOver,
    clear,
    canCancel,
    cancel,
    saveAsList,
    has: (id: string) => items.some((i) => i.id === id),
  };
};
