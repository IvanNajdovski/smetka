'use client';

import { useCallback, useSyncExternalStore } from 'react';

import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { useAuth } from '@/context/auth/useAuth.hook';
import { LocalStorageService } from '@/utils/services/local-storage.services';

import { SHOP_CHAINS_CHANGE_EVENT, SHOP_CHAINS_STORAGE_KEY } from './use-shop-chains.constants';

// The chains a shopper prefers (none picked = all chains): signed in, the
// account's favourite markets (shared with the app and Account settings);
// logged out, kept in this browser. /shop recommends a store of these first.

const EMPTY: string[] = [];
let cachedRaw: string | undefined;
let cached: string[] = EMPTY;

const readLocal = () => {
  const raw = LocalStorageService.get(SHOP_CHAINS_STORAGE_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = raw ? raw.split(',').filter(Boolean) : EMPTY;
  }
  return cached;
};

const subscribe = (onChange: () => void) => {
  window.addEventListener('storage', onChange);
  window.addEventListener(SHOP_CHAINS_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(SHOP_CHAINS_CHANGE_EVENT, onChange);
  };
};

export const useShopChains = () => {
  const { isAuthenticated } = useAuth();
  const { settings, save } = useUserSettings();
  const directory = useChainDirectoryQuery();
  const local = useSyncExternalStore(subscribe, readLocal, () => EMPTY);

  const chains = (directory.data?.chains ?? []).map(({ chain }) => chain);
  // a chain no longer listed is dropped quietly
  const known = (ids: string[]) => (chains.length ? ids.filter((id) => chains.some((c) => c.id === id)) : ids);
  const ids = known(isAuthenticated ? (settings.data?.favoriteChainIds ?? EMPTY) : local);

  const setIds = useCallback(
    (next: string[]) => {
      if (isAuthenticated) save.mutate({ favoriteChainIds: next });
      else {
        if (next.length) LocalStorageService.set(SHOP_CHAINS_STORAGE_KEY, next.join(','));
        else LocalStorageService.delete(SHOP_CHAINS_STORAGE_KEY);
        window.dispatchEvent(new Event(SHOP_CHAINS_CHANGE_EVENT));
      }
    },
    [isAuthenticated, save],
  );

  return {
    ids,
    setIds,
    chains,
    isReady: Boolean(directory.data) && (!isAuthenticated || Boolean(settings.data)),
    isError: directory.isError || settings.isError || save.isError,
    isSaving: save.isPending,
  };
};
