import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { useState } from 'react';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from '@/context/auth/Auth.context.provider';

import type { IProvidersProps } from './providers.types';

export const Providers = ({ children }: IProvidersProps) => {
  // react-navigation's own light/dark palettes only theme the native chrome
  // (stack headers, the card behind a screen during transitions); every
  // screen paints its own bg-background on top, so app colors still come
  // from global.css's tokens
  const colorScheme = useColorScheme();

  const [queryClient] = useState(() => new QueryClient());

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>{children}</ThemeProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
};
