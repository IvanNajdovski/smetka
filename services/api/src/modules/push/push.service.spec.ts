import { readFile } from 'node:fs/promises';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { PushService } from './push.service.js';

// real Postgres, temp tables only (SAVINGS_TEST_SOCKET, see the root CLAUDE.md)
describe.skipIf(!process.env.SAVINGS_TEST_SOCKET)('push registrations in Postgres', () => {
  const ana = '11111111-1111-4111-8111-111111111111';
  const bo = '22222222-2222-4222-8222-222222222222';
  const phone = { token: 'ExponentPushToken[phone]', locale: 'mk' as const };
  const other = { token: 'ExponentPushToken[other]', locale: 'mk' as const };
  const attemptId = 'attempt-1';
  let pg: postgres.Sql;
  let service: PushService;
  const tokens = async () =>
    Object.fromEntries((await pg`select id, push_token from app_users`).map((row) => [row.id, row.push_token]));

  beforeAll(async () => {
    pg = postgres({ host: process.env.SAVINGS_TEST_SOCKET, database: 'postgres', max: 1 });
    await pg.unsafe('create temp table app_users (id uuid primary key, push_token text, push_locale text)');
    const migration = await readFile('drizzle/0116_push_attempts.sql', 'utf8');
    await pg.unsafe(migration.replace('CREATE TABLE IF NOT EXISTS', 'CREATE TEMP TABLE'));
    service = new PushService(drizzle(pg) as unknown as TDrizzleDB);
  });
  beforeEach(async () => {
    await pg.unsafe(`delete from app_users; insert into app_users (id) values ('${ana}'), ('${bo}')`);
  });
  afterAll(() => pg.end());

  it('an attempt registers once: repeated, it renews, and never undoes a removal', async () => {
    expect(await service.setToken(ana, { ...phone, attemptId })).toBe(true);
    expect(await service.setToken(ana, { ...phone, attemptId })).toBe(true);
    await service.removeToken({ token: phone.token, userId: ana });
    expect(await service.setToken(ana, { ...phone, attemptId })).toBe(false);
    expect(await tokens()).toEqual({ [ana]: null, [bo]: null });
    // turned on again
    expect(await service.setToken(ana, { ...phone, attemptId: 'attempt-2' })).toBe(true);
  });

  it("a repeated attempt follows the phone's changed token, but not after a removal or another phone", async () => {
    const changed = { token: 'ExponentPushToken[new]', locale: 'mk' as const, attemptId, previousTokens: [phone.token] };
    await service.setToken(ana, { ...phone, attemptId });
    expect(await service.setToken(ana, changed)).toBe(true);
    expect((await tokens())[ana]).toBe(changed.token);
    await service.removeToken({ token: changed.token, userId: ana });
    expect(await service.setToken(ana, changed)).toBe(false);
    await service.setToken(ana, { ...other, attemptId: 'attempt-2' });
    expect(await service.setToken(ana, changed)).toBe(false);
    expect((await tokens())[ana]).toBe(other.token);
  });

  it('one withdrawn before it arrived registers nothing, for that account only', async () => {
    await service.withdraw(ana, attemptId);
    await service.withdraw(ana, attemptId);
    expect(await service.setToken(ana, { ...phone, attemptId })).toBe(false);
    expect(await service.setToken(bo, { ...phone, attemptId })).toBe(true);
    expect(await tokens()).toEqual({ [ana]: null, [bo]: phone.token });
  });

  it("an old attempt doesn't take over from the account's other phone", async () => {
    await service.setToken(ana, { ...phone, attemptId });
    await service.setToken(ana, { ...other, attemptId: 'attempt-2' });
    expect(await service.setToken(ana, { ...phone, attemptId })).toBe(false);
    expect((await tokens())[ana]).toBe(other.token);
  });

  it('a phone has one account, and builds without attempts still register', async () => {
    expect(await service.setToken(ana, phone)).toBe(true);
    expect(await service.setToken(bo, phone)).toBe(true);
    expect(await tokens()).toEqual({ [ana]: null, [bo]: phone.token });
  });

  it('a renewal follows a changed phone token and never registers', async () => {
    expect(await service.renewToken(ana, phone)).toBe(false);
    await service.setToken(ana, phone);
    expect(await service.renewToken(ana, { ...other, previousTokens: ['ExponentPushToken[older]', phone.token] })).toBe(true);
    expect(await tokens()).toEqual({ [ana]: other.token, [bo]: null });
  });
});
