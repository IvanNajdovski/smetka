import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from '@/context/auth/Auth.context.provider';
import { ConnectionProvider } from '@/context/connection/Connection.context.provider';
import { ShoppingListProvider } from '@/context/shopping-list/ShoppingList.context.provider';
import { LocaleProvider } from '@/context/locale/Locale.context.provider';
import { PushProvider } from '@/context/push/Push.context.provider';
import { ThemeProvider } from '@/context/theme/Theme.context.provider';

import { isKeptOffline } from '@/utils/helpers/offline-cache.helpers';
import { OfflineCacheServices } from '@/utils/services/offline-cache.services';

import type { IProvidersProps } from './providers.types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** what the app last loaded, put back before anything is asked for */
const OFFLINE_CACHE = {
  persister: OfflineCacheServices.persister,
  // change it when a kept answer's shape changes in a way old ones would break
  buster: '1',
  // each answer's own age decides (offline-cache.helpers.ts)
  maxAge: 30 * DAY_MS,
  dehydrateOptions: { shouldDehydrateQuery: isKeptOffline, shouldDehydrateMutation: () => false },
};

const newQueryClient = () => {
  // kept answers stay in memory for the day: dropped from there, they'd be
  // dropped from the phone too. Lists that were browsed go as usual.
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: DAY_MS } } });
  for (const key of [['products', 'page'], ['brands'], ['receipts'], ['spending']])
    client.setQueryDefaults(key, { gcTime: 5 * 60 * 1000 });
  return client;
};

export const Providers = ({ children }: IProvidersProps) => {
  const [queryClient] = useState(newQueryClient);

  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider client={queryClient} persistOptions={OFFLINE_CACHE}>
        <ConnectionProvider>
          <ThemeProvider>
            <LocaleProvider>
              <AuthProvider>
                <PushProvider>
                  <ShoppingListProvider>{children}</ShoppingListProvider>
                </PushProvider>
              </AuthProvider>
            </LocaleProvider>
          </ThemeProvider>
        </ConnectionProvider>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
};
