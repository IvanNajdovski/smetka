import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Alert } from 'react-native';
import { useTranslations } from 'use-intl';
import type { TUserSettingsPatch } from '@smetka/validation';

import { apiClient } from '@/api/api-client';
import { useAuth } from '@/context/auth/useAuth.hook';
import { SHOP_TOWN_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { StorageServices } from '@/utils/services/storage.services';

const FAVOURITES = 'discovery.chains';
const guestSettings = async () => ({
  town: (await StorageServices.get<string>(SHOP_TOWN_STORAGE_KEY)) ?? null,
  favoriteChainIds: (await StorageServices.get<string[]>(FAVOURITES)) ?? [],
});

// Phone-only picks predate account settings. Import them only on an explicit request.
export const usePhoneSettings = (enabled: boolean) =>
  useQuery({
    queryKey: ['user-settings', 'guest'],
    queryFn: guestSettings,
    enabled,
  });

export function useUserSettings() {
  const { user: currentUser, isHydrated, accessToken } = useAuth();
  const user = accessToken ? currentUser : undefined;
  const client = useQueryClient();
  const t = useTranslations();
  const key = ['user-settings', user?.id ?? 'guest'];
  const enabled = isHydrated && (!accessToken || !!user);
  const query = useQuery({
    queryKey: key,
    enabled,
    queryFn: () => (user ? apiClient.getUserSettings() : guestSettings()),
    staleTime: 15000,
  });
  const { refetch } = query;
  useFocusEffect(
    useCallback(() => {
      if (enabled) void refetch({ cancelRefetch: false });
    }, [enabled, refetch]),
  );
  // One save at a time, in order: a second pick made while the first is saving waits for it, so the
  // last answer (the one written to the cache) is always the latest choice.
  const save = useMutation({
    scope: { id: 'user-settings' },
    mutationFn: async (input: TUserSettingsPatch) => {
      if (user) return apiClient.updateUserSettings(input);
      if (input.town === null) await StorageServices.delete(SHOP_TOWN_STORAGE_KEY);
      else if (input.town) await StorageServices.set(SHOP_TOWN_STORAGE_KEY, input.town);
      if (input.favoriteChainIds) await StorageServices.set(FAVOURITES, input.favoriteChainIds);
      return guestSettings();
    },
    onSuccess: async (data) => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, data);
    },
    onError: () => Alert.alert(t('Me.settingsError')),
  });
  return {
    town: enabled ? (query.data?.town ?? undefined) : undefined,
    favourites: enabled ? (query.data?.favoriteChainIds ?? []) : [],
    busy: !enabled || query.isLoading || save.isPending,
    /** whether a save goes to the right place (the account once signed in, else the phone) */
    ready: enabled,
    error: query.isError,
    update: save.mutate,
  };
}
