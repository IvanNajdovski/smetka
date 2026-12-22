import { z } from 'zod';

/** an Expo push token, as expo-notifications' getExpoPushTokenAsync returns it */
export const EXPO_PUSH_TOKEN_RE = /^Expo(nent)?PushToken\[[^\]]{1,200}\]$/;

// POST /push/token: the signed-in phone's push token and the language to
// write its notifications in
const expoTokenSchema = z.string().max(255).regex(EXPO_PUSH_TOKEN_RE);
/** one turning on or sign-in, made up by the phone: it registers once, so a
 *  retry after it was turned off again changes nothing */
const attemptIdSchema = z.string().min(8).max(64);
export const pushTokenSchema = z.object({
  token: expoTokenSchema,
  locale: z.enum(['mk', 'en', 'sq']),
  /** absent from app builds from before it */
  attemptId: attemptIdSchema.optional(),
  /** the tokens this phone may be registered under, if its token changed */
  previousTokens: z.array(expoTokenSchema).max(10).optional(),
});
export type TPushTokenInput = z.infer<typeof pushTokenSchema>;

// POST /push/token/renew: the app started; keeps a registration that is still
// there up to date, never makes one
export const renewPushTokenSchema = pushTokenSchema.omit({ attemptId: true });
export type TRenewPushTokenInput = z.infer<typeof renewPushTokenSchema>;

// POST /push/token/withdraw: an attempt turned off, whether or not it ever
// reached the server; it can't register any more
export const withdrawPushSchema = z.object({ attemptId: attemptIdSchema });
export type TWithdrawPushInput = z.infer<typeof withdrawPushSchema>;

// POST /push/token/remove: this phone gets no more of this account's
// notifications. Without signing in: having the token is the proof
export const removePushTokenSchema = z.object({
  token: pushTokenSchema.shape.token,
  userId: z.string().uuid(),
});
export type TRemovePushTokenInput = z.infer<typeof removePushTokenSchema>;
