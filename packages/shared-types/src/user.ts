export enum UserRoleEnum {
  User = 'user',
  Admin = 'admin',
  // non-human actor recorded in createdBy/updatedBy columns; can never log in
  System = 'system',
}

// Fixed ids (identical in every environment) for the seeded system users —
// see services/api/drizzle/0036_actor_provenance.sql. The all-zero prefix
// makes them stand out from real users' random UUIDs.
export const SYSTEM_USER_IDS = {
  claudeCode: '00000000-0000-0000-0000-00000000c1a0',
  ingestScheduler: '00000000-0000-0000-0000-000000005c4e',
  reviewerClaude: '00000000-0000-0000-0000-00000000c1a1',
} as const;

/** public shape of an app user — never includes passwordHash or verificationToken, which exist only as auth-only columns in services/api's schema.ts, same split as preprop's IUser. */
export interface IAppUser {
  id: string;
  email: string;
  homeCity?: string;
  pushToken?: string;
  /** the language push notifications are written in */
  pushLocale?: 'mk' | 'en' | 'sq';
  emailVerified: boolean;
  role: UserRoleEnum;
  createdAt: string;
}

/** what sign-in, refresh and a password change return: a short-lived
 *  access token for the Authorization header, and the device's refresh
 *  token, which buys the next pair at POST /auth/refresh (used once) */
export interface IAuthTokens {
  accessToken: string;
  refreshToken: string;
}

/** Admin > Users quick filters */
export enum AdminUserFilterEnum {
  Admin = 'admin',
  Disabled = 'disabled',
  Unverified = 'unverified',
}

/** Admin > Users: one account with what it holds */
export interface IAdminUser {
  id: string;
  email: string;
  role: UserRoleEnum;
  emailVerified: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  /** set while the account is disabled: it can't log in and its logins stopped working */
  disabledAt: string | null;
  disabledReason: string | null;
  receiptCount: number;
  listCount: number;
  followedCount: number;
}

/** GET /auth/export: everything stored for the signed-in account */
export interface IAccountExport {
  exportedAt: string;
  account: IAppUser;
  receipts: unknown[];
  shoppingLists: unknown[];
  followedProducts: unknown[];
  notifications: unknown[];
}
