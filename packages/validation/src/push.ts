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
