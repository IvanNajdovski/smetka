import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';

import { DailyUsage } from './daily-usage.helpers.js';
import type { ITrafficAlert } from './traffic-alert.helpers.js';
import { TrafficCounter } from './traffic.helpers.js';
import type { ITrafficRecord } from './traffic-store.js';
import { registerTraffic } from './traffic.hook.js';

const groups = [
  { name: 'product', test: (p: string) => p.startsWith('/landing/products/'), perMinute: 1 },
  { name: 'other', test: () => true, perMinute: 100 },
];

describe('registerTraffic', () => {
  const app = Fastify();
  registerTraffic(app, new TrafficCounter(groups));
  app.get('/landing/products/:id', async () => 'ok');
  app.get('/landing/sitemap', async () => 'ok');

  const visitor = { 'cf-connecting-ip': '203.0.113.7' };

  it('limits a visitor and answers 429 with retry-after', async () => {
    expect((await app.inject({ url: '/landing/products/1', headers: visitor })).statusCode).toBe(200);
    const over = await app.inject({ url: '/landing/products/2', headers: visitor });
    expect(over.statusCode).toBe(429);
    expect(Number(over.headers['retry-after'])).toBeGreaterThan(0);
  });

  it("never limits the site's own server (no cf-connecting-ip)", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await app.inject({ url: '/landing/products/1' })).statusCode).toBe(200);
    }
  });

  it('limits barcode searches on their own, however the query is written', async () => {
    const live = Fastify();
    registerTraffic(live, new TrafficCounter());
    live.get('/landing/products', async () => 'ok');
    const search = async (query: string) => (await live.inject({ url: `/landing/products?${query}`, headers: visitor })).statusCode;
    for (let i = 0; i < 20; i++) expect(await search(`q=${5310000000000 + i}`)).toBe(200);
    expect(await search('q=5310000000099')).toBe(429);
    expect(await search('page=0&%71=%35310000000099+')).toBe(429);
    expect(await search('q=milka')).toBe(200);
  });

  it('serves the sitemap only to the site itself', async () => {
    expect((await app.inject({ url: '/landing/sitemap', headers: visitor })).statusCode).toBe(404);
    expect((await app.inject({ url: '/landing/site%6Dap', headers: visitor })).statusCode).toBe(404);
    expect((await app.inject({ url: '/landing/sitemap' })).statusCode).toBe(200);
  });

  it("refuses a blocked visitor everywhere, and counts what each request took", async () => {
    const live = Fastify();
    const records: ITrafficRecord[] = [];
    const store = { isBlocked: (_ip: string, ua: string) => ua === 'bad', record: (r: ITrafficRecord) => void records.push(r) };
    registerTraffic(live, new TrafficCounter(), undefined, { store });
    live.get('/landing/products', async () => 'ok');
    const get = async (ua: string, url = '/landing/products?pageSize=12') =>
      (await live.inject({ url, headers: { ...visitor, 'user-agent': ua } })).statusCode;
    expect(await get('bad')).toBe(403);
    expect(await get('bad', '/nowhere')).toBe(403);
    expect(await get('good')).toBe(200);
    expect(await get('good', '/nowhere')).toBe(404);
    expect((await live.inject({ url: '/landing/products' })).statusCode).toBe(200); // the site itself: not counted
    expect(records).toMatchObject([
      { route: 'GET /landing/products', refused: true, usage: undefined },
      { route: '(no such address)', refused: true },
      { route: 'GET /landing/products', refused: false, usage: { group: 'listing', units: 12 } },
      { route: '(no such address)', refused: false },
    ]);
  });

  describe('daily limits', () => {
    const start = (enforce: boolean) => {
      const alerts: ITrafficAlert[] = [];
      const live = Fastify();
      const usage = new DailyUsage({ listing: 120, product: 100, 'price-check': 100, barcode: 100 });
      registerTraffic(live, new TrafficCounter(), undefined, { usage, enforce, onCrossed: async (a) => void alerts.push(a) });
      live.get('/landing/products', async () => 'ok');
      const page = async (path = '/landing/products') => live.inject({ url: `${path}?pageSize=60`, headers: visitor });
      return { alerts, page };
    };

    it('only logs and alerts, once, unless enforced', async () => {
      const { alerts, page } = start(false);
      for (let i = 0; i < 4; i++) expect((await page()).statusCode).toBe(200);
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toMatchObject({ ip: '203.0.113.7', group: 'listing', enforced: false, decision: { used: 180, limit: 120 } });
    });

    it('blocks until midnight when enforced, however the path is written', async () => {
      const { page } = start(true);
      expect((await page()).statusCode).toBe(200);
      expect((await page('/landing/%70roducts')).statusCode).toBe(200);
      const over = await page();
      expect(over.statusCode).toBe(429);
      expect(Number(over.headers['retry-after'])).toBeGreaterThan(0);
    });
  });
});
