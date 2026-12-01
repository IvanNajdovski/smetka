import { ForbiddenException, HttpException } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthController } from './auth.controller.js';
import { LOGIN_ATTEMPTS_PER_WINDOW } from './auth.constants.js';
import type { AuthService } from './auth.service.js';

const service = () =>
  ({
    register: vi.fn().mockResolvedValue({ id: 'u1' }),
    login: vi.fn().mockResolvedValue({ accessToken: 't' }),
  }) as unknown as AuthService & { register: ReturnType<typeof vi.fn> };

const req = (ip: string) => ({ headers: {}, ip }) as unknown as FastifyRequest;
const input = { email: 'a@b.mk', password: 'password1' };

describe('AuthController', () => {
  afterEach(() => {
    delete process.env.AUTH_SIGNUP_ENABLED;
  });

  it('refuses registration while sign-up is closed (the default)', async () => {
    const s = service();
    await expect(new AuthController(s).register(input)).rejects.toBeInstanceOf(ForbiddenException);
    expect(s.register).not.toHaveBeenCalled();
  });

  it('registers when AUTH_SIGNUP_ENABLED=true', async () => {
    process.env.AUTH_SIGNUP_ENABLED = 'true';
    const s = service();
    await expect(new AuthController(s).register(input)).resolves.toEqual({ id: 'u1' });
  });

  it('rate limits login per address', async () => {
    const c = new AuthController(service());
    for (let i = 0; i < LOGIN_ATTEMPTS_PER_WINDOW; i++) await c.login(input, req('1.1.1.1'));
    await expect(c.login(input, req('1.1.1.1'))).rejects.toBeInstanceOf(HttpException);
    await expect(c.login(input, req('2.2.2.2'))).resolves.toEqual({ accessToken: 't' });
  });
});
