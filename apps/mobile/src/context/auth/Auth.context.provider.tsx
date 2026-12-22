import { useIsRestoring, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import type { IAuthTokens } from '@smetka/shared-types';

import { apiClient } from '@/api/api-client';
import { ME_QUERY_KEY, useMeQuery } from '@/api/queries/auth/auth.queries';
import { OfflineCacheServices } from '@/utils/services/offline-cache.services';
import { SessionServices } from '@/utils/services/session.services';

import { AuthContext } from './Auth.context';
import type { IAuthProviderProps } from './Auth.context.types';

// Same contract as apps/web's AuthProvider. The difference: web reads
// localStorage synchronously through useSyncExternalStore, while
// expo-secure-store is async, so the token is loaded once in an effect and
// isHydrated flips when that finishes. ApiClient refreshes an expired access
// token by itself; when the refresh is refused it clears the tokens, and the
// subscription below signs the user out here.
export const AuthProvider = ({ children }: IAuthProviderProps) => {
  const queryClient = useQueryClient();

  const [accessToken, setAccessTokenState] = useState<string>();
  const [isHydrated, setIsHydrated] = useState(false);

  // until what the phone kept is back, a signed-in user would look signed out
  const isRestoring = useIsRestoring();
  const meQuery = useMeQuery(Boolean(accessToken));

  // accessToken and user must be both available or both not — a token with
  // no loaded user (still loading, or rejected server-side) isn't a
  // genuinely authenticated state
  const isAuthenticated = Boolean(accessToken) && Boolean(meQuery.data);

  // stays true while asking again, so a retry doesn't take the app back to
  // its first loader (and lose the screen)
  const isUserFailed = Boolean(accessToken) && !meQuery.data && meQuery.errorUpdateCount > 0;
  const { refetch: refetchUser } = meQuery;
  const retryUser = useCallback(() => void refetchUser(), [refetchUser]);

  const setSession = useCallback(
    async (tokens: IAuthTokens) => {
      // drop a previous account's /auth/me result (or its 401) so the new
      // session is checked from scratch
      queryClient.removeQueries({ queryKey: ME_QUERY_KEY });
      await SessionServices.start(tokens);
    },
    [queryClient],
  );

  // this phone's session ends on the server too; the tokens go at once, so a
  // slow or failed request doesn't keep anyone signed in here
  const signOut = useCallback(async () => {
    const refreshToken = await SessionServices.loadRefreshToken();
    await SessionServices.clear();
    if (refreshToken) void apiClient.logout({ refreshToken }).catch(() => undefined);
  }, []);

  useEffect(() => {
    let isCancelled = false;
    let previous: string | undefined;
    const sync = () => {
      void SessionServices.loadAccessToken().then((token) => {
        if (isCancelled) return;
        // signed out (here, or a refused refresh): drop the previous user's
        // cached receipts and spending, the phone's copies too
        if (previous && !token) {
          queryClient.clear();
          void OfflineCacheServices.forget();
        }
        previous = token;
        setAccessTokenState(token);
      });
    };
    const unsubscribe = SessionServices.subscribe(sync);
    SessionServices.loadAccessToken()
      .then((token) => {
        if (isCancelled) return;
        previous = token;
        setAccessTokenState(token);
      })
      .finally(() => {
        if (!isCancelled) setIsHydrated(true);
      });
    return () => {
      isCancelled = true;
      unsubscribe();
    };
  }, [queryClient]);

  return (
    <AuthContext.Provider
      value={{
        accessToken,
        setSession,
        signOut,
        user: meQuery.data,
        isUserLoading: meQuery.isLoading && !isUserFailed,
        isUserFailed,
        isUserRetrying: isUserFailed && meQuery.isFetching,
        retryUser,
        isAuthenticated,
        isHydrated: isHydrated && !isRestoring,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
