import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { UsersAdminService } from './users-admin.service.js';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'u1',
  email: 'a@b.mk',
  role: 'user',
  email_verified: true,
  created_at: '2026-12-01T10:00:00Z',
  last_login_at: null,
  disabled_at: null,
  disabled_reason: null,
  receipt_count: 0,
  list_count: 0,
  followed_count: 0,
  ...over,
});

const service = (r = row()) => {
  const execute = vi.fn().mockResolvedValue([r]);
  return { s: new UsersAdminService({ execute } as unknown as TDrizzleDB), execute };
};

describe('UsersAdminService', () => {
  it("won't let an admin disable or demote their own account", async () => {
    const { s } = service(row({ role: 'admin' }));
    await expect(s.update('u1', { disabled: true }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.update('u1', { role: 'user' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('disabling bumps the token version (signs the user out)', async () => {
    const { s, execute } = service();
    await s.update('u1', { disabled: true, disabledReason: 'spam' }, 'admin1');
    const update = execute.mock.calls.map(([q]) => JSON.stringify(q)).find((q) => q.includes('update app_users'));
    expect(update).toContain('token_version = token_version + 1');
  });

  it('refuses to delete an admin account', async () => {
    const { s } = service(row({ role: 'admin' }));
    await expect(s.remove('u1', 'admin1')).rejects.toBeInstanceOf(BadRequestException);
  });
});
