import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { PushController } from './push.controller.js';
import { PushService } from './push.service.js';

const guards = (method: 'setToken' | 'renewToken' | 'withdraw' | 'removeToken' | 'clearToken') =>
  Reflect.getMetadata('__guards__', PushController.prototype[method]) as unknown[] | undefined;

describe('push token', () => {
  it('needs an account to register, and none to remove', () => {
    expect(guards('setToken')).toEqual([JwtAuthGuard]);
    expect(guards('renewToken')).toEqual([JwtAuthGuard]);
    expect(guards('withdraw')).toEqual([JwtAuthGuard]);
    expect(guards('clearToken')).toEqual([JwtAuthGuard]);
    expect(guards('removeToken')).toBeUndefined();
  });

  it("removes only this phone's token from this account", async () => {
    let where: SQL | undefined;
    const db = { update: () => ({ set: () => ({ where: async (condition: SQL) => void (where = condition) }) }) };
    await new PushService(db as unknown as TDrizzleDB).removeToken({ token: 'ExponentPushToken[a]', userId: 'u1' });
    const query = new PgDialect().sqlToQuery(where as SQL);
    expect(query.sql).toMatch(/"id" = \$1 and .*"push_token" = \$2/);
    expect(query.params).toEqual(['u1', 'ExponentPushToken[a]']);
  });
});
