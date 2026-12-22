import { useCallback, useEffect, useState } from 'react';

import type { TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';
import { StorageServices } from '@/utils/services/storage.services';

import { GUEST_FAVOURITES_MAX, GUEST_FAVOURITES_STORAGE_KEY } from './use-guest-favourites.constants';

// A signed-out user's favourites (apps/web's use-guest-favourites): the heart
// in the product sheet, kept on the phone with name and photo, so Shopping
// can add them without asking the API. The first sign-in follows them on the
// account and forgets them here (the shopping list provider calls
// readGuestFavourites and clearGuestFavourites).

let cache: TShoppingListProduct[] | undefined;
const listeners = new Set<(value: TShoppingListProduct[]) => void>();

const parse = (value: unknown): TShoppingListProduct[] =>
  Array.isArray(value)
    ? value.filter(
        (p): p is TShoppingListProduct =>
          typeof p === 'object' && p !== null && typeof p.id === 'string' && typeof p.name === 'string',
      )
    : [];

export const readGuestFavourites = async (): Promise<TShoppingListProduct[]> => {
  cache ??= parse(await StorageServices.get<unknown>(GUEST_FAVOURITES_STORAGE_KEY));
  return cache;
};

const write = (next: TShoppingListProduct[]) => {
  cache = next;
  if (next.length) void StorageServices.set(GUEST_FAVOURITES_STORAGE_KEY, next);
  else void StorageServices.delete(GUEST_FAVOURITES_STORAGE_KEY);
  listeners.forEach((listener) => listener(next));
};

export const clearGuestFavourites = () => write([]);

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
