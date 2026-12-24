import { z } from 'zod';

// bcrypt silently truncates input beyond 72 bytes, so cap it here
const passwordSchema = z.string().min(8).max(72);
// the language an account email is written in (the site's locale)
const localeSchema = z.enum(['mk', 'en', 'sq']);
// a single-use token from an emailed link (32 random bytes, base64url)
const emailTokenSchema = z.string().min(20).max(100);

export const registerSchema = z.object({
  email: z.string().email(),
  password: passwordSchema,
  homeCity: z.string().min(1).max(120).optional(),
  /** the language of the "confirm your email" message */
  locale: localeSchema.optional(),
});
export type TRegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type TLoginInput = z.infer<typeof loginSchema>;

// POST /auth/refresh and POST /auth/logout: the device's refresh token
export const refreshTokenSchema = z.object({ refreshToken: z.string().min(20).max(200) });
export type TRefreshTokenInput = z.infer<typeof refreshTokenSchema>;

// POST /auth/forgot-password: always answers the same, account or not
export const forgotPasswordSchema = z.object({
  email: z.string().email(),
  locale: localeSchema,
});
export type TForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

// POST /auth/reset-password: the emailed token and the new password
export const resetPasswordSchema = z.object({
  token: emailTokenSchema,
  password: passwordSchema,
});
export type TResetPasswordInput = z.infer<typeof resetPasswordSchema>;

// POST /auth/verify-email
export const verifyEmailSchema = z.object({ token: emailTokenSchema });
export type TVerifyEmailInput = z.infer<typeof verifyEmailSchema>;

// POST /auth/resend-verification (logged in)
export const resendVerificationSchema = z.object({ locale: localeSchema });
export type TResendVerificationInput = z.infer<typeof resendVerificationSchema>;

// POST /auth/change-password (logged in): signs out every other device
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});
export type TChangePasswordInput = z.infer<typeof changePasswordSchema>;

// POST /auth/change-email (logged in): the account moves to newEmail once
// the link sent there is opened
export const changeEmailSchema = z.object({
  newEmail: z.string().email(),
  password: z.string().min(1),
  locale: localeSchema,
});
export type TChangeEmailInput = z.infer<typeof changeEmailSchema>;

// POST /auth/delete-account (logged in): the password again, so a left-open
// session can't delete the account
export const deleteAccountSchema = z.object({ password: z.string().min(1) });
export type TDeleteAccountInput = z.infer<typeof deleteAccountSchema>;

// PATCH /admin/users/:id: role and disabling; disabling signs the user out
export const updateAdminUserSchema = z
  .object({
    role: z.enum(['user', 'admin']).optional(),
    disabled: z.boolean().optional(),
    disabledReason: z.string().trim().max(300).nullable().optional(),
  })
  .refine((v) => v.role !== undefined || v.disabled !== undefined, { message: 'nothing to change' });
export type TUpdateAdminUserInput = z.infer<typeof updateAdminUserSchema>;

// PATCH /watchlist/:productId/notify: the bell on a followed product
export const watchlistNotifySchema = z.object({ notify: z.boolean() });
// POST /watchlist/:productId: `notify` sets the bell; `quiet` (a scanned
// receipt's products) starts a newly followed one with it off
export const followProductSchema = z.object({ notify: z.boolean().optional(), quiet: z.boolean().optional() });
export type TFollowProduct = z.infer<typeof followProductSchema>;
export type TWatchlistNotifyInput = z.infer<typeof watchlistNotifySchema>;
