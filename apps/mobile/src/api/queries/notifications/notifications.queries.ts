import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import * as notificationsService from '@/api/services/notifications/notifications.service';
import { useAuth } from '@/context/auth/useAuth.hook';

const ONE_MINUTE_MS = 60 * 1000;

/** by account, so the next one on this phone never sees the last one's */
export const notificationFeedKey = (userId?: string) => ['notifications', userId, 'feed'];

/** the account's inbox, the website's too, newest first, 30 at a time */
export const useNotificationFeedQuery = () => {
  const { isAuthenticated, user } = useAuth();
  return useInfiniteQuery({
    queryKey: notificationFeedKey(user?.id),
    enabled: isAuthenticated && !!user,
    initialPageParam: '',
    queryFn: ({ pageParam }) => notificationsService.getNotifications(pageParam ? { before: pageParam } : {}),
    getNextPageParam: (page) => (page.more ? page.items.at(-1)?.id : undefined),
    staleTime: ONE_MINUTE_MS,
  });
};

/** the header's and Profile's count; 0 signed out */
export const useUnreadNotificationsCount = (): number => useNotificationFeedQuery().data?.pages[0]?.unread ?? 0;

/** one entry ({ id }) or everything up to one ({ through }) */
export const useMarkNotificationsReadMutation = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: notificationsService.markNotificationsRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationFeedKey(user?.id) }),
  });
};
