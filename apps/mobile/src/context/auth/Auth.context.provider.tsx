import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { ME_QUERY_KEY, useMeQuery } from '@/api/queries/auth/auth.queries';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { SessionServices } from '@/utils/services/session.services';

import { AuthContext } from './Auth.context';
import type { IAuthProviderProps } from './Auth.context.types';

// Same contract as apps/web's AuthProvider. The difference: web reads
// localStorage synchronously through useSyncExternalStore, while
// expo-secure-store is async, so the token is loaded once in an effect and
// isHydrated flips when that finishes.
export const AuthProvider = ({ children }: IAuthProviderProps) => {
  const queryClient = useQueryClient();

  const [accessToken, setAccessTokenState] = useState<string>();
  const [isHydrated, setIsHydrated] = useState(false);

  const meQuery = useMeQuery(Boolean(accessToken));

  // an expired/revoked token: there's no refresh endpoint yet (see the root
  // CLAUDE.md's Auth note), so treat it as signed out — derived here rather
  // than cleared from state in an effect
  const isTokenRejected = ErrorHelpers.isUnauthorized(meQuery.error);
  const effectiveAccessToken = isTokenRejected ? undefined : accessToken;

  // accessToken and user must be both available or both not — a token with
  // no loaded user (still loading, or rejected server-side) isn't a
  // genuinely authenticated state
  const isAuthenticated = Boolean(effectiveAccessToken) && Boolean(meQuery.data);

  const setAccessToken = useCallback(
    async (token: string) => {
      await SessionServices.setAccessToken(token);
      // drop a previous token's /auth/me result (or its 401) so the new
      // token is checked from scratch
      queryClient.removeQueries({ queryKey: ME_QUERY_KEY });
      setAccessTokenState(token);
    },
    [queryClient],
  );

  const clearAccessToken = useCallback(async () => {
    await SessionServices.clearAccessToken();
    setAccessTokenState(undefined);
    // drop the previous user's cached receipts/spending
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    let isCancelled = false;
    SessionServices.loadAccessToken()
      .then((token) => {
        if (!isCancelled) setAccessTokenState(token);
      })
      .finally(() => {
        if (!isCancelled) setIsHydrated(true);
      });
    return () => {
      isCancelled = true;
    };
  }, []);

  // keep secure storage in sync with a rejected token, so it isn't retried
  // on the next app start
  useEffect(() => {
    if (isTokenRejected) {
      void SessionServices.clearAccessToken();
    }
  }, [isTokenRejected]);

  return (
    <AuthContext.Provider
      value={{
        accessToken: effectiveAccessToken,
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
