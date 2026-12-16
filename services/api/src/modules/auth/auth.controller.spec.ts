import { ForbiddenException, HttpException } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthController } from './auth.controller.js';
import { EMAIL_REQUESTS_PER_ADDRESS, LOGIN_ATTEMPTS_PER_WINDOW, SIGNUPS_PER_SENDER, SIGNUPS_SITE_PER_WINDOW } from './auth.constants.js';
import type { AuthService } from './auth.service.js';

const service = () =>
  ({
    register: vi.fn().mockResolvedValue({ id: 'u1' }),
    login: vi.fn().mockResolvedValue({ accessToken: 't' }),
    forgotPassword: vi.fn().mockResolvedValue({ ok: true }),
  }) as unknown as AuthService & { register: ReturnType<typeof vi.fn>; forgotPassword: ReturnType<typeof vi.fn> };

const req = (ip: string) => ({ headers: {}, ip }) as unknown as FastifyRequest;
const input = { email: 'a@b.mk', password: 'password1' };

describe('AuthController', () => {
  afterEach(() => {
    delete process.env.AUTH_SIGNUP_ENABLED;
  });

  it('refuses registration while sign-up is closed (the default)', async () => {
    const s = service();
    await expect(new AuthController(s).register(input, req('9.9.9.9'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(s.register).not.toHaveBeenCalled();
  });

  it('registers when AUTH_SIGNUP_ENABLED=true', async () => {
    process.env.AUTH_SIGNUP_ENABLED = 'true';
    const s = service();
    await expect(new AuthController(s).register(input, req('9.9.9.9'))).resolves.toEqual({ id: 'u1' });
  });

  it('rate limits sign-up per address', async () => {
    process.env.AUTH_SIGNUP_ENABLED = 'true';
    const s = service();
    const c = new AuthController(s);
    for (let i = 0; i < SIGNUPS_PER_SENDER; i++) await c.register(input, req('4.4.4.4'));
    await expect(c.register(input, req('4.4.4.4'))).rejects.toBeInstanceOf(HttpException);
    await expect(c.register(input, req('5.5.5.5'))).resolves.toEqual({ id: 'u1' });
    expect(s.register).toHaveBeenCalledTimes(SIGNUPS_PER_SENDER + 1);
  });

  it('caps sign-ups site-wide', async () => {
    process.env.AUTH_SIGNUP_ENABLED = 'true';
    const c = new AuthController(service());
    for (let i = 0; i < SIGNUPS_SITE_PER_WINDOW; i++) await c.register(input, req(`6.6.${i >> 8}.${i & 255}`));
    await expect(c.register(input, req('7.7.7.7'))).rejects.toBeInstanceOf(HttpException);
  });

  it('rate limits login per address', async () => {
    const c = new AuthController(service());
    for (let i = 0; i < LOGIN_ATTEMPTS_PER_WINDOW; i++) await c.login(input, req('1.1.1.1'));
    await expect(c.login(input, req('1.1.1.1'))).rejects.toBeInstanceOf(HttpException);
    await expect(c.login({ ...input, email: 'other@b.mk' }, req('2.2.2.2'))).resolves.toEqual({ accessToken: 't' });
  });

  it('rate limits login per account across addresses', async () => {
    const c = new AuthController(service());
    for (let i = 0; i < LOGIN_ATTEMPTS_PER_WINDOW; i++) await c.login({ ...input, email: 'A@b.mk' }, req(`3.3.3.${i}`));
    await expect(c.login(input, req('4.4.4.4'))).rejects.toBeInstanceOf(HttpException);
  });

  it('forgot password answers the same past the per-address limit, without sending', async () => {
    const s = service();
    const c = new AuthController(s);
    const body = { email: 'a@b.mk', locale: 'mk' as const };
    for (let i = 0; i < EMAIL_REQUESTS_PER_ADDRESS + 2; i++) {
      await expect(c.forgotPassword(body, req(`5.5.5.${i}`))).resolves.toEqual({ ok: true });
    }
    expect(s.forgotPassword).toHaveBeenCalledTimes(EMAIL_REQUESTS_PER_ADDRESS);
  });
});
