import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';

import type { TPushTokenInput, TRemovePushTokenInput } from '@smetka/validation';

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
