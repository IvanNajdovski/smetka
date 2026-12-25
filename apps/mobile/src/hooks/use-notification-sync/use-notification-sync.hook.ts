import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { notificationFeedKey } from '@/api/queries/notifications/notifications.queries';
import * as notificationsService from '@/api/services/notifications/notifications.service';
import { useAuth } from '@/context/auth/useAuth.hook';

/**
 * Keeps the unread count right (mounted once, in RootNavigator): the inbox is
 * asked for again when a push arrives and when the app comes back, and the
 * entry a tapped push was about counts as read. Opening the push's screen is
 * PushProvider's.
 */
export const useNotificationSync = () => {
  const { isAuthenticated, user } = useAuth();
  const queryClient = useQueryClient();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string>(undefined);
  const userId = isAuthenticated ? user?.id : undefined;

  useEffect(() => {
    if (!userId) return;
    const refresh = () => void queryClient.invalidateQueries({ queryKey: notificationFeedKey(userId) });
    const received = Notifications.addNotificationReceivedListener(refresh);
    const active = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => {
      received.remove();
      active.remove();
    };
  }, [queryClient, userId]);

  useEffect(() => {
    const request = response?.notification.request;
    const url = request?.content.data?.url;
    if (!userId || !response || !request || request.identifier === handled.current || typeof url !== 'string') return;
    handled.current = request.identifier;
    // the same product can have an entry from another day
    const day = new Date(response.notification.date).toISOString().slice(0, 10);
    void (async () => {
      const page = await notificationsService.getNotifications({});
      const opened = page.items.filter((item) => !item.read && item.target === url && item.day === day);
      if (!opened.length) return;
      await Promise.all(opened.map(({ id }) => notificationsService.markNotificationsRead({ id })));
      await queryClient.invalidateQueries({ queryKey: notificationFeedKey(userId) });
    })().catch(() => undefined);
  }, [queryClient, response, userId]);
};
