import { z } from 'zod';

// bcrypt silently truncates input beyond 72 bytes, so cap it here
const passwordSchema = z.string().min(8).max(72);

export const registerSchema = z.object({
  email: z.string().email(),
  password: passwordSchema,
  homeCity: z.string().min(1).max(120).optional(),
});
export type TRegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type TLoginInput = z.infer<typeof loginSchema>;

// PATCH /watchlist/:productId/notify: the bell on a followed product
export const watchlistNotifySchema = z.object({ notify: z.boolean() });
export type TWatchlistNotifyInput = z.infer<typeof watchlistNotifySchema>;
