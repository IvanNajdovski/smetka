import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { INotificationPreferences, NotificationKindEnum } from '@smetka/shared-types';
import type { TNotificationPageQuery } from '@smetka/validation';

import * as notificationsService from '@/api/services/notifications/notifications.service';
import { useAuth } from '@/context/auth/useAuth.hook';
import type { TLocale } from '@/i18n/routing';
import { NOTIFICATIONS_REFETCH_MS } from '@/utils/constants/notifications.constants';
import { BrowserPushServices } from '@/utils/services/browser-push.services';

// keyed by user, so a second account in the same tab never sees the first's
const notificationsKey = (userId: string | undefined) => ['notifications', userId];

// the inbox, 30 at a time; `kind` 'all' and `unreadOnly` false is the full feed
export const useNotificationFeedQuery = (kind: NotificationKindEnum | 'all' = 'all', unreadOnly = false) => {
  const { user, isAuthenticated } = useAuth();
  return useInfiniteQuery({
    queryKey: [...notificationsKey(user?.id), 'feed', kind, unreadOnly],
    enabled: isAuthenticated && !!user,
    initialPageParam: '',
    queryFn: ({ pageParam }) => {
      const query: TNotificationPageQuery = {};
      if (pageParam) query.before = pageParam;
      if (kind !== 'all') query.kind = kind;
      if (unreadOnly) query.unread = '1';
      return notificationsService.getNotifications(query);
    },
    getNextPageParam: (page) => (page.more ? page.items.at(-1)?.id : undefined),
    refetchInterval: NOTIFICATIONS_REFETCH_MS,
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
