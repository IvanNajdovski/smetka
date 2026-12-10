import { afterEach, describe, expect, it } from 'vitest';

import { accountEmail, accountLink } from './auth-emails.js';
import { hashToken } from './auth.service.js';

describe('account emails', () => {
  afterEach(() => {
    delete process.env.PUBLIC_SITE_URL;
  });

  it('links to the page in the reader\'s language on the public site', () => {
    expect(accountLink('reset', 'sq', 'abc')).toBe('https://smetka.mk/sq/reset-password?token=abc');
    process.env.PUBLIC_SITE_URL = 'http://localhost:3000/';
    expect(accountLink('verify', 'en', 'a+b')).toBe('http://localhost:3000/en/verify-email?token=a%2Bb');
  });

  it('writes the email in the asked language, link in text and html', () => {
    const m = accountEmail('reset', 'mk', 'a@b.mk', 'https://smetka.mk/mk/reset-password?token=x&y');
    expect(m.subject).toContain('лозинка');
    expect(m.text).toContain('https://smetka.mk/mk/reset-password?token=x&y');
    expect(m.html).toContain('token=x&amp;y');
  });

  it('stores only a sha256 of the token', () => {
    expect(hashToken('abc')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken('abc')).not.toContain('abc');
  });
});
