import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { isNetworkQuery } from '@/utils/helpers/offline-cache.helpers';
import { OfflineCacheServices } from '@/utils/services/offline-cache.services';

import { ConnectionContext } from './Connection.context';
import type { IConnectionContextValue, IConnectionProviderProps } from './Connection.context.types';

/** while offline, what's on screen is asked for again this often */
const RETRY_MS = 15_000;

// Told from the requests themselves, not from the phone's network state: a
// full Wi-Fi sign with nothing behind it is offline too. Any answer, an
// error included, means there's a connection.
export const ConnectionProvider = ({ children }: IConnectionProviderProps) => {
  const client = useQueryClient();
  const [state, setState] = useState<IConnectionContextValue>({ isOffline: false });
  const { isOffline } = state;

  useEffect(() => {
    const goOffline = () =>
      setState((current) => {
        if (current.isOffline) return current;
        const answered = client
          .getQueryCache()
          .getAll()
          .filter((q) => isNetworkQuery(q.queryKey));
        const last = Math.max(0, ...answered.map((q) => q.state.dataUpdatedAt));
        return { isOffline: true, lastOnlineAt: last || undefined };
      });
    const goOnline = () => setState((current) => (current.isOffline ? { isOffline: false } : current));
    return client.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || !isNetworkQuery(event.query.queryKey)) return;
      const { action } = event;
      if (action.type === 'success') {
        if (!action.manual) goOnline();
      } else if (action.type === 'failed' || action.type === 'error') {
        if (ErrorHelpers.isNetwork(action.error)) goOffline();
        else goOnline();
      }
    });
  }, [client]);

  useEffect(() => {
    if (!isOffline) return;
    const again = () => {
      if (AppState.currentState === 'active')
        void client.refetchQueries({ type: 'active', predicate: (q) => q.isStale() || q.state.status === 'error' });
    };
    const timer = setInterval(again, RETRY_MS);
    return () => clearInterval(timer);
  }, [client, isOffline]);

  // the last seconds' answers aren't lost when the app is closed
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') OfflineCacheServices.flush();
    });
    return () => subscription.remove();
  }, []);

  return <ConnectionContext.Provider value={state}>{children}</ConnectionContext.Provider>;
};
