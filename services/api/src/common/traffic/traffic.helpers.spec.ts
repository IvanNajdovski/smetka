import { describe, expect, it } from 'vitest';

import { clientIp, groupOf, pathOf, TrafficCounter } from './traffic.helpers.js';

describe('groupOf', () => {
  it.each([
    ['/landing/products/abc', 'GET', 'product'],
    ['/landing/products/abc/stores', 'GET', 'product'],
    ['/landing/products/rows', 'GET', 'other'],
    ['/landing/products', 'GET', 'other'],
    ['/landing/deals/page', 'GET', 'other'],
    ['/landing/companies/x/deals', 'GET', 'other'],
    ['/shop/plan', 'POST', 'shop'],
    ['/shop/towns', 'GET', 'other'],
    ['/auth/login', 'POST', 'other'],
    ['/landing/hero', 'GET', 'other'],
  ])('%s %s -> %s', (p, m, g) => {
    expect(groupOf(p, m).name).toBe(g);
  });
});

describe('groupOf with a search term', () => {
  it.each([
    ['5310123456789', 'barcode'],
    [' 5310123456789 ', 'barcode'], // the route trims it too
    ['53101234', 'barcode'],
    ['531012345678', 'barcode'],
    ['5310123', 'other'],
    ['milka 100', 'other'],
    [undefined, 'other'],
  ])('q=%s -> %s', (q, g) => {
    expect(groupOf('/landing/products', 'GET', q).name).toBe(g);
  });
});

describe('pathOf / clientIp', () => {
  it('drops the query and a trailing slash', () => {
    expect(pathOf('/landing/products/?page=3')).toBe('/landing/products');
    expect(pathOf('/')).toBe('/');
    expect(pathOf('/landing/%70roducts/x')).toBe('/landing/products/x');
    expect(pathOf('/bad%')).toBe('/bad%');
  });

  it('reads cf-connecting-ip only', () => {
    expect(clientIp({ 'cf-connecting-ip': ' 203.0.113.7 ' })).toBe('203.0.113.7');
    expect(clientIp({ 'x-forwarded-for': '203.0.113.7' })).toBeUndefined();
  });
});

describe('TrafficCounter', () => {
  const groups = [
    { name: 'product', test: (p: string) => p.startsWith('/p/'), perMinute: 2 },
    { name: 'other', test: () => true, perMinute: 100 },
  ];

  it('allows up to the limit per minute, per IP and group, then resets', () => {
    let t = 60_000 * 10 + 15_000;
    const c = new TrafficCounter(groups, () => t);
    expect(c.hit('a', '/p/1', 'GET').allowed).toBe(true);
    expect(c.hit('a', '/p/2', 'GET').allowed).toBe(true);
    const over = c.hit('a', '/p/3', 'GET');
    expect(over).toEqual({ allowed: false, group: 'product', retryAfterSeconds: 45 });
    expect(c.hit('a', '/x', 'GET').allowed).toBe(true); // other group
    expect(c.hit('b', '/p/1', 'GET').allowed).toBe(true); // other IP
    t += 60_000;
    expect(c.hit('a', '/p/4', 'GET').allowed).toBe(true); // next minute
  });

  it('reports the busiest IPs and starts over', () => {
    const c = new TrafficCounter(groups, () => 0);
    for (let i = 0; i < 4; i++) c.hit('a', '/p/1', 'GET', 'curl/8');
    c.hit('b', '/x', 'GET', 'Mozilla');
    const r = c.report(1);
    expect(r).toMatchObject({ ips: 2, requests: 5, blocked: 2 });
    expect(r.busiest).toEqual([{ ip: 'a', requests: 4, blocked: 2, groups: { product: 4 }, userAgent: 'curl/8' }]);
    expect(c.report().requests).toBe(0);
  });
});
