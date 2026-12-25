import type { TMarkNotificationsReadInput, TNotificationPageQuery } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getNotifications = (query: TNotificationPageQuery) => apiClient.getNotifications(query);

export const markNotificationsRead = (input: TMarkNotificationsReadInput) => apiClient.markNotificationsRead(input);
