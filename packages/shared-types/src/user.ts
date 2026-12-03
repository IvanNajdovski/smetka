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
