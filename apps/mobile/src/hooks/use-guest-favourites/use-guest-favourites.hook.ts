import { useCallback, useEffect, useState } from 'react';

import type { TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { StorageServices } from '@/utils/services/storage.services';

import {
  GUEST_FAVOURITES_MAX,
  GUEST_FAVOURITES_STORAGE_KEY,
  UNMOVED_FAVOURITES_STORAGE_PREFIX,
} from './use-guest-favourites.constants';

// A signed-out user's favourites (apps/web's use-guest-favourites): the heart
// in the product sheet, kept on the phone with name and photo, so Shopping
// can add them without asking the API. The first sign-in follows them on the
// account and forgets them here (the shopping list provider calls
// moveGuestFavourites).

let cache: TShoppingListProduct[] | undefined;
const listeners = new Set<(value: TShoppingListProduct[]) => void>();

const parse = (value: unknown): TShoppingListProduct[] =>
  Array.isArray(value)
    ? value.filter(
        (p): p is TShoppingListProduct =>
          typeof p === 'object' && p !== null && typeof p.id === 'string' && typeof p.name === 'string',
      )
    : [];

const readGuestFavourites = async (): Promise<TShoppingListProduct[]> => {
  cache ??= parse(await StorageServices.get<unknown>(GUEST_FAVOURITES_STORAGE_KEY));
  return cache;
};

const write = (next: TShoppingListProduct[]) => {
  cache = next;
  if (next.length) void StorageServices.set(GUEST_FAVOURITES_STORAGE_KEY, next);
  else void StorageServices.delete(GUEST_FAVOURITES_STORAGE_KEY);
  listeners.forEach((listener) => listener(next));
};

// handing the phone's favourites to an account: one at a time, so two
// accounts never take the same ones
let claiming: Promise<unknown> = Promise.resolve();
// each account's moves, one after the other: a slow one's failures never
// put back what a later one followed
const moving = new Map<string, Promise<unknown>>();

/** Makes the phone's favourites this account's to follow; resolves to all it
 *  has waiting. `isKept` is false when the phone couldn't store them under
 *  the account: they stay the guest's until followed. */
const claimFavourites = async (key: string, isStale: () => boolean) => {
  const guest = await readGuestFavourites();
  const unmoved = parse(await StorageServices.get<unknown>(key));
  if (isStale()) return { all: [], isKept: true };
  const all = [...new Map([...unmoved, ...guest].map((p) => [p.id, p])).values()];
  if (guest.length === 0) return { all, isKept: true };
  const isKept = await StorageServices.set(key, all);
  // even if it signed out meanwhile: they're under its key now. Ones added
  // since stay the guest's
  if (isKept) dropGuest(guest);
  return { all, isKept };
};

const dropGuest = (gone: TShoppingListProduct[]) => {
  const ids = new Set(gone.map((p) => p.id));
  write((cache ?? []).filter((p) => !ids.has(p.id)));
};

const move = async (
  userId: string,
  follow: (id: string) => Promise<unknown>,
  isStale: () => boolean,
): Promise<number> => {
  const key = UNMOVED_FAVOURITES_STORAGE_PREFIX + userId;
  const claim = claiming.then(() => claimFavourites(key, isStale));
  claiming = claim;
  const { all, isKept } = await claim;
  if (all.length === 0 || isStale()) return 0;
  const results = await Promise.allSettled(all.map((p) => follow(p.id)));
  const failed = all.filter((_, i) => {
    const result = results[i];
    // a product that's gone can't be followed later either
    return result.status === 'rejected' && !ErrorHelpers.isMissing(result.reason);
  });
  // a write that fails here leaves the longer copy: following twice is harmless
  if (failed.length === 0) await StorageServices.delete(key);
  else if (isKept) await StorageServices.set(key, failed);
  if (!isKept) dropGuest(all.filter((p) => !failed.includes(p)));
  return results.filter((result) => result.status === 'fulfilled').length;
};

/** Follows the phone's favourites on the account just signed in to; resolves
 *  to how many were. They become that account's at once: one that fails is
 *  kept under its id for the next call, so it's neither lost nor given to
 *  the next account. `isStale` turns true when the account signs out. */
export const moveGuestFavourites = (
  userId: string,
  follow: (id: string) => Promise<unknown>,
  isStale: () => boolean,
): Promise<number> => {
  const run = (moving.get(userId) ?? Promise.resolve()).then(() => move(userId, follow, isStale));
  // follow and storage failures are handled in move; nothing here rejects
  moving.set(userId, run);
  return run;
};

export const useGuestFavourites = () => {
  const [favourites, setFavourites] = useState<TShoppingListProduct[]>(cache ?? []);

  const toggle = useCallback(async (product: TShoppingListProduct) => {
    const current = await readGuestFavourites();
    write(
      current.some((p) => p.id === product.id)
        ? current.filter((p) => p.id !== product.id)
        : [...current, product].slice(-GUEST_FAVOURITES_MAX),
    );
  }, []);

  useEffect(() => {
    let active = true;
    void readGuestFavourites().then((value) => {
      if (active) setFavourites(value);
    });
    listeners.add(setFavourites);
    return () => {
      active = false;
      listeners.delete(setFavourites);
    };
  }, []);

  return { favourites, has: (id: string) => favourites.some((p) => p.id === id), toggle };
};
