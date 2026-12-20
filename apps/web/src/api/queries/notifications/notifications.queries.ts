import { useEffect } from 'react';
import type { InfiniteData } from '@tanstack/react-query';
import type { IWebNotificationPage } from '@smetka/shared-types';
import { apiClient } from '@/api/api-client';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { INotificationPreferences, NotificationKindEnum } from '@smetka/shared-types';
import type { TNotificationPageQuery } from '@smetka/validation';

import * as notificationsService from '@/api/services/notifications/notifications.service';
import { useAuth } from '@/context/auth/useAuth.hook';
import type { TLocale } from '@/i18n/routing';
import { BrowserPushServices } from '@/utils/services/browser-push.services';

// keyed by user, so a second account in the same tab never sees the first's
const notificationsKey = (userId: string | undefined) => ['notifications', userId];

export const useNotificationFeedQuery = (kinds: readonly NotificationKindEnum[] = [], unreadOnly = false) => {
  const kind = [...kinds].sort().join(',');
  const { user, isAuthenticated } = useAuth();
  return useInfiniteQuery({
    queryKey: [...notificationsKey(user?.id), 'feed', kind, unreadOnly],
    enabled: isAuthenticated && !!user,
    initialPageParam: '',
    queryFn: ({ pageParam }) => {
      const query: TNotificationPageQuery = {};
      if (pageParam) query.before = pageParam;
      if (kind) query.kind = kind;
      if (unreadOnly) query.unread = '1';
      return notificationsService.getNotifications(query);
    },
    getNextPageParam: (page) => (page.more ? page.items.at(-1)?.id : undefined),
    staleTime: 15 * 1000,
  });
};

// the header's and the user menu's badge
export const useUnreadNotificationsCount = () => useNotificationFeedQuery().data?.pages[0]?.unread ?? 0;

// one entry ({ id }) or everything up to one ({ through })
export const useMarkNotificationsReadMutation = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: notificationsService.markNotificationsRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...notificationsKey(user?.id), 'feed'] }),
  });
};

export const useNotificationPreferencesQuery = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...notificationsKey(user?.id), 'preferences'],
    queryFn: notificationsService.getNotificationPreferences,
    enabled: !!user,
  });
};

// saves the muted kinds; the cache takes the new values on success
export const useUpdateNotificationPreferencesMutation = (locale: TLocale) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const key = [...notificationsKey(user?.id), 'preferences'];
  return useMutation({
    mutationFn: (values: INotificationPreferences) =>
      notificationsService.updateNotificationPreferences({
        locale,
        muted: values.muted,
        browserMuted: values.browserMuted,
      }),
    onSuccess: (_, values) => queryClient.setQueryData(key, values),
  });
};

// whether this browser can and does receive push for the user
export const useBrowserPushStateQuery = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...notificationsKey(user?.id), 'browser'],
    queryFn: BrowserPushServices.getState,
    enabled: !!user,
    retry: false,
  });
};

// turns this browser's push on (asking permission) or off
export const useToggleBrowserPushMutation = (publicKey: string | null, locale: TLocale) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (enable: boolean) => {
      if (!enable) return BrowserPushServices.disable();
      if (!publicKey) throw new Error('Browser push is not set up on this site');
      return BrowserPushServices.enable(publicKey, locale);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...notificationsKey(user?.id), 'browser'] }),
  });
};

// Mount once inside AuthProvider. The unfiltered first page holds the latest known ID.
export function NotificationStream() {
  const { user, isAuthenticated } = useAuth();
  const userId = user?.id;
  const client = useQueryClient();

  useEffect(() => {
    if (!userId || !isAuthenticated) return;
    const feed = [...notificationsKey(userId), 'feed'];
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let delay = 1000;

    async function sync(ready: boolean) {
      if (ready) {
        const page = client.getQueryData<InfiniteData<IWebNotificationPage>>([...feed, '', false])?.pages[0];
        const missed = await apiClient.getMissedNotifications(page?.items[0]?.id ?? '0');
        if (signal.aborted || (!missed.items.length && missed.unread === page?.unread)) return;
      }
      // Refresh all active filters from the newest page, even after a gap larger than 30.
      await client.invalidateQueries({ queryKey: feed }, { throwOnError: true });
    }

    async function connect() {
      let reader: ReadableStreamDefaultReader<string> | undefined;
      try {
        const response = await apiClient.openNotificationStream(signal);
        if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) {
          await response.body?.cancel();
          throw new Error('Notification stream unavailable');
        }
        reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        while (!signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          const lines = (buffer + value).split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            if (line.trim() === 'data: ready' || line.trim() === 'data: changed') {
              await sync(line.trim() === 'data: ready');
              delay = 1000;
            }
          }
        }
      } catch {
        // Reconnect after transport or catch-up failures.
      } finally {
        await reader?.cancel().catch(() => undefined);
        if (!signal.aborted) {
          timer = setTimeout(connect, delay);
          delay = Math.min(delay * 2, 30000);
        }
      }
    }
    void connect();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [client, isAuthenticated, userId]);
  return null;
}
