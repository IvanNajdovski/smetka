import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { PushController } from './push.controller.js';
import { PushService } from './push.service.js';

const guards = (method: 'setToken' | 'renewToken' | 'removeToken' | 'clearToken') =>
  Reflect.getMetadata('__guards__', PushController.prototype[method]) as unknown[] | undefined;

describe('push token', () => {
  it('needs an account to register, and none to remove', () => {
    expect(guards('setToken')).toEqual([JwtAuthGuard]);
    expect(guards('renewToken')).toEqual([JwtAuthGuard]);
    expect(guards('clearToken')).toEqual([JwtAuthGuard]);
    expect(guards('removeToken')).toBeUndefined();
  });

  it.each([
    ['this phone', undefined, [{ id: 'u1' }], true],
    ['this phone under its old token', 'ExponentPushToken[old]', [{ id: 'u1' }], true],
    ['no phone, or another one', undefined, [], false],
  ])('a renewal when the account has %s', async (_, previousToken, rows, registered) => {
    const wheres: SQL[] = [];
    const tx = {
      update: () => ({
        set: () => ({
          where: (condition: SQL) => {
            wheres.push(condition);
            return { returning: async () => rows };
          },
        }),
      }),
    };
    const db = { transaction: (run: (t: typeof tx) => unknown) => run(tx) };
    const service = new PushService(db as unknown as TDrizzleDB);
    const token = 'ExponentPushToken[a]';
    expect(await service.renewToken('u1', { token, locale: 'mk', previousToken })).toBe(registered);
    const [first, second] = wheres.map((where) => new PgDialect().sqlToQuery(where));
    expect(first.sql).toMatch(/"id" = \$1 and .*"push_token" in/);
    expect(first.params).toEqual(['u1', token, ...(previousToken ? [previousToken] : [])]);
    // nobody else keeps the token, and a refused renewal touches nobody
    expect(second?.params).toEqual(registered ? [token, 'u1'] : undefined);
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
