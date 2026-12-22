import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Alert } from 'react-native';
import { useTranslations } from 'use-intl';
import type { IShopPrefs, IUserSettings } from '@smetka/shared-types';
import type { TUserSettingsPatch } from '@smetka/validation';

import { apiClient } from '@/api/api-client';
import { useAuth } from '@/context/auth/useAuth.hook';
import { SHOP_PREFS_STORAGE_KEY, SHOP_TOWN_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { SessionServices } from '@/utils/services/session.services';
import { StorageServices } from '@/utils/services/storage.services';

const FAVOURITES = 'discovery.chains';
const guestSettings = async () => ({
  town: (await StorageServices.get<string>(SHOP_TOWN_STORAGE_KEY)) ?? null,
  favoriteChainIds: (await StorageServices.get<string[]>(FAVOURITES)) ?? [],
  shop: (await StorageServices.get<IShopPrefs>(SHOP_PREFS_STORAGE_KEY)) ?? {},
});

// Phone-only picks predate account settings. Import them only on an explicit request.
export const usePhoneSettings = (enabled: boolean) =>
  useQuery({
    queryKey: ['user-settings', 'guest'],
    queryFn: guestSettings,
    enabled,
  });

interface ISettingsChange {
  /** SessionServices' when it was made: live, so it holds with the screen gone too */
  session: number;
  patch: TUserSettingsPatch;
}

const isSameSession = ({ session }: { session: number }) => session === SessionServices.currentSession();

export function useUserSettings() {
  const { user: currentUser, isHydrated, accessToken } = useAuth();
  const user = accessToken ? currentUser : undefined;
  const client = useQueryClient();
  const t = useTranslations();
  const owner = user?.id ?? 'guest';
  const key = ['user-settings', owner];
  const enabled = isHydrated && (!accessToken || !!user);
  const read = () => (user ? apiClient.getUserSettings() : guestSettings());
  const query = useQuery({
    queryKey: key,
    enabled,
    queryFn: read,
    staleTime: 15000,
  });
  const { refetch } = query;
  useFocusEffect(
    useCallback(() => {
      if (enabled) void refetch({ cancelRefetch: false });
    }, [enabled, refetch]),
  );
  // One save at a time, in order: a second pick made while the first is saving waits for it, so the
  // last answer (the one written to the cache) is always the latest choice. `shop` holds only the
  // prefs that change (undefined clears one): the API replaces them whole, so they're put on the
  // saved ones when it's their turn, read first when they haven't loaded.
  const save = useMutation({
    scope: { id: 'user-settings' },
    mutationFn: async ({ patch, ...from }: ISettingsChange) => {
      if (!isSameSession(from)) throw new Error('Account changed');
      const saved = patch.shop && (client.getQueryData<IUserSettings>(key) ?? (await read()));
      // the read may have taken long, and the request goes out as whoever is signed in now
      if (!isSameSession(from)) throw new Error('Account changed');
      const input = saved ? { ...patch, shop: { ...saved.shop, ...patch.shop } } : patch;
      if (user) return apiClient.updateUserSettings(input);
      if (input.town === null) await StorageServices.delete(SHOP_TOWN_STORAGE_KEY);
      else if (input.town) await StorageServices.set(SHOP_TOWN_STORAGE_KEY, input.town);
      if (input.favoriteChainIds) await StorageServices.set(FAVOURITES, input.favoriteChainIds);
      if (input.shop) await StorageServices.set(SHOP_PREFS_STORAGE_KEY, input.shop);
      return guestSettings();
    },
    onSuccess: async (data, from) => {
      if (!isSameSession(from)) return;
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, data);
    },
    onError: (_error, from) => {
      if (isSameSession(from)) Alert.alert(t('Me.settingsError'));
    },
  });
  const update = (patch: TUserSettingsPatch, options?: { onSuccess?: () => void; onSettled?: () => void }) =>
    save.mutate({ session: SessionServices.currentSession(), patch }, options);
  return {
    town: enabled ? (query.data?.town ?? undefined) : undefined,
    favourites: enabled ? (query.data?.favoriteChainIds ?? []) : [],
    /** where and how they shop (docs/shopping-flow.md, section 3); {} until saved */
    shop: (enabled ? query.data?.shop : undefined) ?? ({} as IShopPrefs),
    /** whether the saved settings have loaded (the plan waits so it doesn't ask again) */
    loaded: enabled && query.isSuccess,
    busy: !enabled || query.isLoading || save.isPending,
    /** whether a save goes to the right place (the account once signed in, else the phone) */
    ready: enabled,
    error: query.isError,
    /** reads the settings again after `error` */
    retry: () => void refetch(),
    update,
    /** whose settings these are */
    owner,
  };
}
