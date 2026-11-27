import { describe, expect, it } from 'vitest';

import { ReportRateLimiter, senderOf } from './site-reports.helpers.js';

describe('ReportRateLimiter', () => {
  it('lets a sender send up to the limit per window, then again in the next', () => {
    const limiter = new ReportRateLimiter(2, 100, 1000);
    expect(limiter.allow('a', 0)).toBe(true);
    expect(limiter.allow('a', 10)).toBe(true);
    expect(limiter.allow('a', 20)).toBe(false);
    expect(limiter.allow('b', 20)).toBe(true);
    expect(limiter.allow('a', 1000)).toBe(true);
  });

  it('caps the whole site whoever sends', () => {
    const limiter = new ReportRateLimiter(5, 2, 1000);
    expect(limiter.allow('a', 0)).toBe(true);
    expect(limiter.allow('b', 0)).toBe(true);
    expect(limiter.allow('c', 0)).toBe(false);
  });
});

describe('senderOf', () => {
  it('takes the first forwarded hop, else the socket address', () => {
    expect(senderOf({ 'x-forwarded-for': '1.2.3.4, 10.0.0.1' }, '10.0.0.1')).toBe('1.2.3.4');
    expect(senderOf({}, '10.0.0.1')).toBe('10.0.0.1');
  });
});
