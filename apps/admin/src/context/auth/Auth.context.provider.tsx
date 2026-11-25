'use client';

import { useCallback, useSyncExternalStore } from 'react';

import { useMeQuery } from '@/api/queries/auth/auth.queries';
import { SessionServices } from '@/utils/services/session.services';

import { AuthContext } from './Auth.context';
import type { IAuthProviderProps } from './Auth.context.types';

const accessTokenListeners = new Set<() => void>();

const subscribeToAccessToken = (listener: () => void) => {
  accessTokenListeners.add(listener);
  return () => accessTokenListeners.delete(listener);
};

const notifyAccessTokenChanged = () => accessTokenListeners.forEach((listener) => listener());

// isHydrated never changes after the first client read, so there's nothing to
// subscribe to — this is just a way to get "false during SSR, true on the
// client" without a setState-in-effect (getServerSnapshot / getSnapshot are
// what actually differ, same mechanism as accessToken above)
const noopSubscribe = () => () => {};
const getIsHydratedSnapshot = () => true;
const getIsHydratedServerSnapshot = () => false;

export const AuthProvider = ({ children }: IAuthProviderProps) => {
  // localStorage isn't available during SSR — useSyncExternalStore is the
  // React-sanctioned way to read it, since its getServerSnapshot keeps the
  // server render and the client's first (pre-hydration) render in sync
  const accessToken = useSyncExternalStore(
    subscribeToAccessToken,
    SessionServices.getAccessToken,
    () => undefined,
  );

  const isHydrated = useSyncExternalStore(
    noopSubscribe,
    getIsHydratedSnapshot,
    getIsHydratedServerSnapshot,
  );

  const setAccessToken = useCallback((token: string) => {
    SessionServices.setAccessToken(token);
    notifyAccessTokenChanged();
  }, []);

  const clearAccessToken = useCallback(() => {
    SessionServices.clearAccessToken();
    notifyAccessTokenChanged();
  }, []);

  const meQuery = useMeQuery(Boolean(accessToken));

  // accessToken and user must be both available or both not — a token with no
  // loaded user (still loading, or the token was rejected server-side) isn't
  // a genuinely authenticated state.
  const isAuthenticated = Boolean(accessToken) && Boolean(meQuery.data);

  return (
    <AuthContext.Provider
      value={{
        accessToken,
        setAccessToken,
        clearAccessToken,
        user: meQuery.data,
        isUserLoading: meQuery.isLoading,
        isAuthenticated,
        isHydrated,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
