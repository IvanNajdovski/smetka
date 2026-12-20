'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationStream } from '@/api/queries/notifications/notifications.queries';
import { useState } from 'react';

import { AuthProvider } from '@/context/auth/Auth.context.provider';
import { ModalProvider } from '@/context/modal/Modal.context.provider';
import { ShoppingListProvider } from '@/context/shopping-list/ShoppingList.context.provider';
import { ThemeProvider } from '@/context/theme/Theme.context.provider';
import { ModalRenderer } from '@/components/modals/modal-renderer/modal-renderer.component';

import type { IProvidersProps } from './providers.types';

export const Providers = ({ children }: IProvidersProps) => {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <NotificationStream />
          <ShoppingListProvider>
            <ModalProvider>
              {children}
              <ModalRenderer />
            </ModalProvider>
          </ShoppingListProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
};
