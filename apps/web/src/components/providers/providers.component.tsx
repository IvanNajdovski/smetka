'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';

import { AuthProvider } from '@/context/auth/Auth.context.provider';
import { ThemeProvider } from '@/context/theme/Theme.context.provider';

import type { IProvidersProps } from './providers.types';

export const Providers = ({ children }: IProvidersProps) => {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>{children}</AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
};
