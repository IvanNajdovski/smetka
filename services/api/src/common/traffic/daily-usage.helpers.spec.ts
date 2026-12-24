import { describe, expect, it } from 'vitest';

import { DailyUsage, maskIp, usageOf, visitorOf } from './daily-usage.helpers.js';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `id${i}`).join(',');

describe('usageOf', () => {
  it.each([
    ['/landing/products', { pageSize: '60' }, 'listing', 60],
    ['/landing/products', {}, 'listing', 24],
    ['/landing/products', { pageSize: '-5' }, 'listing', 24],
    ['/landing/products', { pageSize: '9999' }, 'listing', 60],
    ['/landing/products', { pageSize: '60', ids: ids(3) }, 'listing', 3],
    ['/landing/products', { q: '5310123456789' }, 'barcode', 1],
    ['/landing/deals/page', { pageSize: '12' }, 'listing', 12],
    ['/landing/products/:id/similar', { pageSize: '12' }, 'listing', 12],
    ['/landing/products/:id', {}, 'product', 1],
    ['/landing/products/:id/stores', {}, 'product', 1],
    ['/landing/products/:id/price-check', {}, 'price-check', 1],
    ['/landing/products/price-checks', { ids: ids(12) }, 'price-check', 12],
  ])('%s %o -> %s %i', (route, query, group, units) => {
    expect(usageOf(route, query)).toEqual({ group, units });
  });

  it('ignores what is not product data', () => {
    expect(usageOf('/landing/hero')).toBeUndefined();
    expect(usageOf('/auth/login')).toBeUndefined();
    expect(usageOf(undefined)).toBeUndefined();
  });
});

describe('visitorOf / maskIp', () => {
  it('counts an IPv6 /64 as one visitor', () => {
    expect(visitorOf('2a01:4f8:1:2:aaaa::1')).toBe(visitorOf('2a01:4f8:1:2:bbbb:0:0:9'));
    expect(visitorOf('2a01:4f8:1:2::1')).not.toBe(visitorOf('2a01:4f8:1:3::1'));
    expect(visitorOf('2a01:4f8::1')).toBe('2a01:4f8:0:0::/64');
    expect(visitorOf('203.0.113.7')).toBe('203.0.113.7');
  });

  it('masks the visitor', () => {
    expect(maskIp('203.0.113.7')).toBe('203.0.113.x');
    expect(maskIp('2a01:4f8:1:2::1')).toBe('2a01:4f8:…');
  });
});

describe('DailyUsage', () => {
  const limits = { listing: 100, product: 10, 'price-check': 10, barcode: 10 };

  it('says once when a visitor crosses, and starts over the next UTC day', () => {
    let t = Date.UTC(2026, 11, 24, 23, 59, 0);
    const usage = new DailyUsage(limits, () => t);
    expect(usage.add('a', 'listing', 100)).toMatchObject({ over: false, crossed: false });
    expect(usage.add('a', 'listing', 60)).toMatchObject({ over: true, crossed: true, used: 160, secondsLeft: 60 });
    expect(usage.add('a', 'listing', 60)).toMatchObject({ over: true, crossed: false });
    expect(usage.add('b', 'listing', 60).over).toBe(false);
    expect(usage.add('a', 'product', 1).over).toBe(false);
    t += 60_000;
    expect(usage.add('a', 'listing', 60)).toMatchObject({ over: false, used: 60 });
  });

  it("takes back what a visitor had before a restart", () => {
    const usage = new DailyUsage(limits, () => 0);
    usage.add('a', 'listing', 10); // before the database answered
    usage.seed('a', 'listing', 85);
    expect(usage.add('a', 'listing', 5)).toMatchObject({ used: 100, over: false });
    expect(usage.add('a', 'listing', 1).crossed).toBe(true);
  });

  it('reports what most visitors stay under', () => {
    const usage = new DailyUsage(limits, () => 0);
    expect(usage.report()).toEqual([]);
    for (let i = 1; i <= 100; i++) usage.add(`v${i}`, 'listing', i);
    const [r] = usage.report(2);
    expect(r).toMatchObject({ group: 'listing', visitors: 100, p95: 95, p99: 99 });
    expect(r.heaviest.map((v) => v.used)).toEqual([100, 99]);
  });
});
