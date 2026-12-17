import type { TMarkNotificationsReadInput, TNotificationPageQuery, TNotificationPreferencesInput, TBrowserSubscriptionInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getNotifications = (query: TNotificationPageQuery) => apiClient.getNotifications(query);

export const markNotificationsRead = (input: TMarkNotificationsReadInput) => apiClient.markNotificationsRead(input);

export const getNotificationPreferences = () => apiClient.getNotificationPreferences();

export const updateNotificationPreferences = (input: TNotificationPreferencesInput) =>
  apiClient.updateNotificationPreferences(input);

export const subscribeBrowserPush = (input: TBrowserSubscriptionInput) => apiClient.subscribeBrowserPush(input);

export const getBrowserPushStatus = (endpoint: string) => apiClient.getBrowserPushStatus(endpoint);

export const unsubscribeBrowserPush = (endpoint: string) => apiClient.unsubscribeBrowserPush(endpoint);
