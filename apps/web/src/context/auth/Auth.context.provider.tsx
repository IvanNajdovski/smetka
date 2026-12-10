'use client';

import { useCallback, useSyncExternalStore } from 'react';

import type { IAuthTokens } from '@smetka/shared-types';

import { apiClient } from '@/api/api-client';
import { useMeQuery } from '@/api/queries/auth/auth.queries';
import { SessionServices } from '@/utils/services/session.services';

import { AuthContext } from './Auth.context';
import type { IAuthProviderProps } from './Auth.context.types';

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
    SessionServices.subscribe,
    SessionServices.getAccessToken,
    () => undefined,
  );

  const isHydrated = useSyncExternalStore(
    noopSubscribe,
    getIsHydratedSnapshot,
    getIsHydratedServerSnapshot,
  );

  const setSession = useCallback((tokens: IAuthTokens) => SessionServices.setTokens(tokens), []);

  // this device's session ends on the server too; the tokens go at once, so
  // a slow or failed request doesn't keep anyone signed in here
  const signOut = useCallback(() => {
    const refreshToken = SessionServices.getRefreshToken();
    SessionServices.clear();
    if (refreshToken) void apiClient.logout({ refreshToken }).catch(() => undefined);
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
        setSession,
        signOut,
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
