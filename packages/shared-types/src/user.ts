export enum UserRoleEnum {
  User = 'user',
  Admin = 'admin',
}

/** public shape of an app user — never includes passwordHash or verificationToken, which exist only as auth-only columns in services/api's schema.ts, same split as preprop's IUser. */
export interface IAppUser {
  id: string;
  email: string;
  homeCity?: string;
  pushToken?: string;
  emailVerified: boolean;
  role: UserRoleEnum;
  createdAt: string;
}
