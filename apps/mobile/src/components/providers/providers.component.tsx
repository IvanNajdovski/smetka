import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from '@/context/auth/Auth.context.provider';
import { ShoppingListProvider } from '@/context/shopping-list/ShoppingList.context.provider';
import { LocaleProvider } from '@/context/locale/Locale.context.provider';
import { PushProvider } from '@/context/push/Push.context.provider';
import { ThemeProvider } from '@/context/theme/Theme.context.provider';

import type { IProvidersProps } from './providers.types';

export const Providers = ({ children }: IProvidersProps) => {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <LocaleProvider>
            <AuthProvider>
              <PushProvider>
                <ShoppingListProvider>{children}</ShoppingListProvider>
              </PushProvider>
            </AuthProvider>
          </LocaleProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
};
