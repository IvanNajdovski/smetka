import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, ne } from 'drizzle-orm';

import type { TPushTokenInput, TRemovePushTokenInput, TRenewPushTokenInput } from '@smetka/validation';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { appUsers } from '../database/schema.js';

/** the phone's push token per account: set when notifications are on, cleared when off or on sign-out */
@Injectable()
export class PushService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async setToken(userId: string, input: TPushTokenInput): Promise<void> {
    // a phone moves to the account that signed in last: one token, one account
    await this.db.transaction(async (tx) => {
      await tx.update(appUsers).set({ pushToken: null }).where(eq(appUsers.pushToken, input.token));
      await tx
        .update(appUsers)
        .set({ pushToken: input.token, pushLocale: input.locale })
        .where(eq(appUsers.id, userId));
    });
  }

  /** false, and nothing changed, unless this phone is the one the account has */
  async renewToken(userId: string, { token, locale, previousToken }: TRenewPushTokenInput): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const renewed = await tx
        .update(appUsers)
        .set({ pushToken: token, pushLocale: locale })
        .where(
          and(eq(appUsers.id, userId), inArray(appUsers.pushToken, previousToken ? [token, previousToken] : [token])),
        )
        .returning({ id: appUsers.id });
      if (renewed.length === 0) return false;
      await tx
        .update(appUsers)
        .set({ pushToken: null })
        .where(and(eq(appUsers.pushToken, token), ne(appUsers.id, userId)));
      return true;
    });
  }

  /** only while the account still has this very token: a late removal never
   *  silences the account's other phone or the phone's next account */
  async removeToken({ token, userId }: TRemovePushTokenInput): Promise<void> {
    await this.db
      .update(appUsers)
      .set({ pushToken: null })
      .where(and(eq(appUsers.id, userId), eq(appUsers.pushToken, token)));
  }

  async clearToken(userId: string): Promise<void> {
    await this.db.update(appUsers).set({ pushToken: null }).where(eq(appUsers.id, userId));
  }
}
