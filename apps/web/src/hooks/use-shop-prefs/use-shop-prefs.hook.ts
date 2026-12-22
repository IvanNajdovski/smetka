'use client';

import { useCallback, useEffect, useState } from 'react';
import type { IShopPrefs } from '@smetka/shared-types';

import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { useAuth } from '@/context/auth/useAuth.hook';
import { LocalStorageService } from '@/utils/services/local-storage.services';

import {
  SHOP_MAX_KM_OPTIONS,
  SHOP_MAX_KM_STORAGE_KEY,
  SHOP_PIN_STORAGE_KEY,
  SHOP_PREFS_STORAGE_KEY,
} from '@/components/layouts/shop-plan-panel/shop-plan-panel.constants';

// a guest's saved prefs; the pin and distance kept before prefs existed come along once
const readGuest = (): IShopPrefs => {
  try {
    const saved = LocalStorageService.get(SHOP_PREFS_STORAGE_KEY);
    if (saved) return JSON.parse(saved) as IShopPrefs;
  } catch {
    // unreadable: start again
  }
  const prefs: IShopPrefs = {};
  const [lat, lng] = (LocalStorageService.get(SHOP_PIN_STORAGE_KEY) ?? '').split(',').map(Number);
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat && lng) prefs.place = { lat, lng };
  const km = SHOP_MAX_KM_OPTIONS.find((o) => o === Number(LocalStorageService.get(SHOP_MAX_KM_STORAGE_KEY)));
  if (km) prefs.maxKm = km;
  return prefs;
};

/**
 * Where and how the shopper shops (docs/shopping-flow.md, section 3): the
 * account's when signed in, else this browser's. `ready` once known, so a
 * page doesn't ask for a location that is already saved.
 */
export const useShopPrefs = () => {
  const { isAuthenticated, isHydrated } = useAuth();
  const { settings, save } = useUserSettings();
  const [guest, setGuest] = useState<IShopPrefs | undefined>(undefined);

  useEffect(() => {
    // the browser's copy, read once after hydration
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isHydrated && !isAuthenticated) setGuest(readGuest());
  }, [isHydrated, isAuthenticated]);

  const prefs: IShopPrefs | undefined = isAuthenticated ? settings.data?.shop : guest;
  const ready = isHydrated && (isAuthenticated ? !settings.isLoading : guest !== undefined);

  const update = useCallback(
    (next: IShopPrefs) => {
      if (isAuthenticated) {
        save.mutate({ shop: next });
      } else {
        LocalStorageService.set(SHOP_PREFS_STORAGE_KEY, JSON.stringify(next));
        LocalStorageService.delete(SHOP_PIN_STORAGE_KEY);
        LocalStorageService.delete(SHOP_MAX_KM_STORAGE_KEY);
        setGuest(next);
      }
    },
    [isAuthenticated, save],
  );

  return { prefs: prefs ?? {}, ready, update };
};
