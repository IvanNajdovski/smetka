import type { TPushTokenInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

/** this phone's Expo push token for the signed-in account, and its language */
export const setPushToken = (input: TPushTokenInput) => apiClient.setPushToken(input);

/** no more notifications for this account (off, or signing out) */
export const clearPushToken = () => apiClient.clearPushToken();
