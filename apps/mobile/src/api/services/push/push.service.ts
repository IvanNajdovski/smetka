import type { TPushTokenInput, TRemovePushTokenInput, TRenewPushTokenInput, TWithdrawPushInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

/** this phone's Expo push token for the signed-in account, and its language */
export const setPushToken = (input: TPushTokenInput) => apiClient.setPushToken(input);

/** at launch: keeps this phone's registration if it's still there, never makes one */
export const renewPushToken = (input: TRenewPushTokenInput) => apiClient.renewPushToken(input);

/** an attempt to register, turned off: it can't register any more */
export const withdrawPush = (input: TWithdrawPushInput) => apiClient.withdrawPush(input);

/** no more notifications for this account on this phone; needs no sign-in */
export const removePushToken = (input: TRemovePushTokenInput) => apiClient.removePushToken(input);
