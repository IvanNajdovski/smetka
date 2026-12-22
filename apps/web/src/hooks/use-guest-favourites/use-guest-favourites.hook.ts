'use client';

import { useCallback, useSyncExternalStore } from 'react';

import type { TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';
import { LocalStorageService } from '@/utils/services/local-storage.services';

import { GUEST_FAVOURITES_CHANGE_EVENT, GUEST_FAVOURITES_MAX, GUEST_FAVOURITES_STORAGE_KEY } from './use-guest-favourites.constants';

// A logged-out visitor's favourites: the heart in the product menu, kept in
// this browser (name and photo too, so /shop can add them without asking the
// API). The first sign-in follows them on the account and forgets them here
// (`importGuestFavourites`, called by the shopping list provider).

const EMPTY: TShoppingListProduct[] = [];
let cachedRaw: string | undefined;
let cached: TShoppingListProduct[] = EMPTY;

export const readGuestFavourites = (): TShoppingListProduct[] => {
  const raw = LocalStorageService.get(GUEST_FAVOURITES_STORAGE_KEY);
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cached = Array.isArray(parsed)
      ? parsed.filter(
          (p): p is TShoppingListProduct =>
            typeof p === 'object' && p !== null && typeof p.id === 'string' && typeof p.name === 'string',
        )
      : EMPTY;
  } catch {
    cached = EMPTY;
  }
  return cached;
};

const write = (next: TShoppingListProduct[]) => {
  if (next.length) LocalStorageService.set(GUEST_FAVOURITES_STORAGE_KEY, JSON.stringify(next));
  else LocalStorageService.delete(GUEST_FAVOURITES_STORAGE_KEY);
  window.dispatchEvent(new Event(GUEST_FAVOURITES_CHANGE_EVENT));
};

export const clearGuestFavourites = () => write([]);

const subscribe = (onChange: () => void) => {
  const onStorage = (e: StorageEvent) => {
    if (e.key === GUEST_FAVOURITES_STORAGE_KEY) onChange();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(GUEST_FAVOURITES_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(GUEST_FAVOURITES_CHANGE_EVENT, onChange);
  };
};

export const useGuestFavourites = () => {
  const favourites = useSyncExternalStore(subscribe, readGuestFavourites, () => EMPTY);

  const toggle = useCallback((product: TShoppingListProduct) => {
    const current = readGuestFavourites();
    write(
      current.some((p) => p.id === product.id)
        ? current.filter((p) => p.id !== product.id)
        : [...current, product].slice(-GUEST_FAVOURITES_MAX),
    );
  }, []);

  return { favourites, has: (id: string) => favourites.some((p) => p.id === id), toggle };
};
