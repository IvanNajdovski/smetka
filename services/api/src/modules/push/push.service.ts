import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, ne } from 'drizzle-orm';

import type { TPushTokenInput, TRemovePushTokenInput, TRenewPushTokenInput } from '@smetka/validation';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { appUsers, pushAttempts } from '../database/schema.js';

type TDb = Pick<TDrizzleDB, 'insert' | 'update'>;

/** the phone's push token per account: set when notifications are on, cleared when off or on sign-out */
@Injectable()
export class PushService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  /** An attempt registers once: repeated, it only renews, so it can't undo
   *  an Off that came after it. False when that finds nothing to renew. */
  async setToken(userId: string, { attemptId, ...input }: TPushTokenInput): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      if (attemptId && !(await this.useAttempt(tx, userId, attemptId))) return this.renew(tx, userId, input);
      await tx.update(appUsers).set({ pushToken: input.token, pushLocale: input.locale }).where(eq(appUsers.id, userId));
      await this.takeFromOthers(tx, userId, input.token);
      return true;
    });
  }

  /** false, and nothing changed, unless this phone is the one the account has */
  async renewToken(userId: string, input: TRenewPushTokenInput): Promise<boolean> {
    return this.db.transaction((tx) => this.renew(tx, userId, input));
  }

  /** turned off before it was confirmed, or before it even arrived */
  async withdraw(userId: string, attemptId: string): Promise<void> {
    await this.useAttempt(this.db, userId, attemptId);
  }

  private async useAttempt(db: TDb, userId: string, attemptId: string): Promise<boolean> {
    const used = await db
      .insert(pushAttempts)
      .values({ userId, attemptId })
      .onConflictDoNothing()
      .returning({ attemptId: pushAttempts.attemptId });
    return used.length > 0;
  }

  private async renew(db: TDb, userId: string, { token, locale, previousToken }: TRenewPushTokenInput): Promise<boolean> {
    const renewed = await db
      .update(appUsers)
      .set({ pushToken: token, pushLocale: locale })
      .where(
        and(eq(appUsers.id, userId), inArray(appUsers.pushToken, previousToken ? [token, previousToken] : [token])),
      )
      .returning({ id: appUsers.id });
    if (renewed.length === 0) return false;
    await this.takeFromOthers(db, userId, token);
    return true;
  }

  /** a phone moves to the account that signed in last: one token, one account */
  private async takeFromOthers(db: TDb, userId: string, token: string): Promise<void> {
    await db
      .update(appUsers)
      .set({ pushToken: null })
      .where(and(eq(appUsers.pushToken, token), ne(appUsers.id, userId)));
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
