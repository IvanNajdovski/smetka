import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';

import type { TDrizzleDB } from '../../modules/database/drizzle.provider.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

const run = async (payload: Record<string, unknown>, account: Record<string, unknown> | undefined) => {
  const jwt = { verify: vi.fn().mockReturnValue(payload) } as unknown as JwtService;
  const db = { execute: vi.fn().mockResolvedValue(account ? [account] : []) } as unknown as TDrizzleDB;
  const request: { headers: Record<string, string>; user?: { role: string } } = { headers: { authorization: 'Bearer t' } };
  const ctx = { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
  const ok = await new JwtAuthGuard(jwt, db).canActivate(ctx);
  return { ok, request };
};

describe('JwtAuthGuard', () => {
  it('lets a current login through with the role from the account row', async () => {
    const { ok, request } = await run({ sub: 'u1', role: 'user', tv: 2 }, { role: 'admin', token_version: 2, disabled: false, live: true });
    expect(ok).toBe(true);
    expect(request.user?.role).toBe('admin');
  });

  it('a token from before versions counts as version 0', async () => {
    await expect(run({ sub: 'u1', role: 'user' }, { role: 'user', token_version: 0, disabled: false, live: true })).resolves.toMatchObject({ ok: true });
  });

  it('refuses a login from before a password change', async () => {
    await expect(run({ sub: 'u1', tv: 0 }, { role: 'user', token_version: 1, disabled: false, live: true })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('refuses a disabled or deleted account', async () => {
    await expect(run({ sub: 'u1', tv: 0 }, { role: 'user', token_version: 0, disabled: true, live: true })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(run({ sub: 'u1', tv: 0 }, undefined)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuses an access token whose device session has ended (signed out, password changed)', async () => {
    await expect(
      run({ sub: 'u1', tv: 0, sid: 's1' }, { role: 'user', token_version: 0, disabled: false, live: false }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
