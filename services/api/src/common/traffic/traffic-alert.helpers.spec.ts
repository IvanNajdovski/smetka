import { afterEach, describe, expect, it, vi } from 'vitest';

import { alertText, createAlerter, MAX_ALERTS_PER_DAY, type ITrafficAlert } from './traffic-alert.helpers.js';

const alert: ITrafficAlert = {
  ip: '203.0.113.7',
  group: 'listing',
  decision: { over: true, crossed: true, used: 10_020, limit: 10_000, secondsLeft: 60 },
  userAgent: 'curl/8 <!channel> https://evil.example',
  enforced: false,
};

afterEach(() => vi.unstubAllGlobals());

describe('alertText', () => {
  it("keeps the visitor's address and any link or mention out", () => {
    const text = alertText(alert);
    expect(text).toContain('203.0.113.x');
    expect(text).not.toContain('203.0.113.7');
    expect(text).not.toMatch(/<|!|https:/);
    expect(text).toContain('log only');
  });
});

describe('createAlerter', () => {
  it('posts at most MAX_ALERTS_PER_DAY a day', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response());
    vi.stubGlobal('fetch', fetchMock);
    let t = 0;
    const send = createAlerter('https://hook.example', vi.fn(), () => t);
    for (let i = 0; i < MAX_ALERTS_PER_DAY + 5; i++) await send(alert);
    expect(fetchMock).toHaveBeenCalledTimes(MAX_ALERTS_PER_DAY);
    expect(fetchMock.mock.lastCall?.[1].body).toContain('last alert today');
    t += 24 * 60 * 60_000;
    await send(alert);
    expect(fetchMock).toHaveBeenCalledTimes(MAX_ALERTS_PER_DAY + 1);
  });

  it('never throws, and does nothing without a webhook', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('down'));
    vi.stubGlobal('fetch', fetchMock);
    const warn = vi.fn();
    await createAlerter(undefined, warn)(alert);
    expect(fetchMock).not.toHaveBeenCalled();
    await createAlerter('https://hook.example', warn)(alert);
    expect(warn).toHaveBeenCalledWith('alert webhook failed: TypeError');
  });
});
