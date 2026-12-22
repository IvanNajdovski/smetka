import type { TPushTokenInput, TRemovePushTokenInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

/** this phone's Expo push token for the signed-in account, and its language */
export const setPushToken = (input: TPushTokenInput) => apiClient.setPushToken(input);

/** no more notifications for this account on this phone; needs no sign-in */
export const removePushToken = (input: TRemovePushTokenInput) => apiClient.removePushToken(input);
