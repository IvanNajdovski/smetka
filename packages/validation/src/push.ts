import { z } from 'zod';

/** an Expo push token, as expo-notifications' getExpoPushTokenAsync returns it */
export const EXPO_PUSH_TOKEN_RE = /^Expo(nent)?PushToken\[[^\]]{1,200}\]$/;

// POST /push/token: the signed-in phone's push token and the language to
// write its notifications in
export const pushTokenSchema = z.object({
  token: z.string().max(255).regex(EXPO_PUSH_TOKEN_RE),
  locale: z.enum(['mk', 'en', 'sq']),
});
export type TPushTokenInput = z.infer<typeof pushTokenSchema>;

// POST /push/token/renew: the app started; keeps a registration that is still
// there up to date, never makes one (previousToken: the phone's token when
// it registered, if that changed)
export const renewPushTokenSchema = pushTokenSchema.extend({
  previousToken: pushTokenSchema.shape.token.optional(),
});
export type TRenewPushTokenInput = z.infer<typeof renewPushTokenSchema>;

// POST /push/token/remove: this phone gets no more of this account's
// notifications. Without signing in: having the token is the proof
export const removePushTokenSchema = z.object({
  token: pushTokenSchema.shape.token,
  userId: z.string().uuid(),
});
export type TRemovePushTokenInput = z.infer<typeof removePushTokenSchema>;
