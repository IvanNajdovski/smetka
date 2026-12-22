import type { PersistedClient, Persister } from '@tanstack/react-query-persist-client';

import { OFFLINE_CACHE_STORAGE_KEY, SHOPPING_LISTS_COPY_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { isAccountQuery, pickKept } from '@/utils/helpers/offline-cache.helpers';

import { SessionServices } from './session.services';
import { StorageServices } from './storage.services';

/** the cache changes many times while a screen loads; it's written this often at most */
const WRITE_EVERY_MS = 3000;

let next: PersistedClient | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

const write = () => {
  timer = undefined;
  if (!next) return;
  const { clientState, ...client } = next;
  next = undefined;
  void StorageServices.set(OFFLINE_CACHE_STORAGE_KEY, {
    ...client,
    clientState: { mutations: [], queries: pickKept(clientState.queries, Date.now()) },
  });
};

/**
 * What the app last loaded, kept on the phone so it opens without a
 * connection (utils/helpers/offline-cache.helpers.ts picks what). React
 * Query's persister (Providers).
 */
export class OfflineCacheServices {
  static readonly persister: Persister = {
    persistClient: (client) => {
      next = client;
      timer ??= setTimeout(write, WRITE_EVERY_MS);
    },
    restoreClient: async () => {
      const client = await StorageServices.get<PersistedClient>(OFFLINE_CACHE_STORAGE_KEY);
      if (!client?.clientState?.queries) return undefined;
      const isSignedIn = Boolean(await SessionServices.loadAccessToken().catch(() => undefined));
      const queries = pickKept(client.clientState.queries, Date.now());
      return {
        ...client,
        clientState: {
          mutations: [],
          queries: isSignedIn ? queries : queries.filter(({ queryKey }) => !isAccountQuery(queryKey)),
        },
      };
    },
    removeClient: () => OfflineCacheServices.forget(),
  };

  /** writes what's waiting: the app is going to the background */
  static flush(): void {
    if (!timer) return;
    clearTimeout(timer);
    write();
  }

  /** at sign-out: nothing of the account stays on the phone */
  static async forget(): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    next = undefined;
    await Promise.all([
      StorageServices.delete(OFFLINE_CACHE_STORAGE_KEY),
      StorageServices.delete(SHOPPING_LISTS_COPY_STORAGE_KEY),
    ]);
  }
}
