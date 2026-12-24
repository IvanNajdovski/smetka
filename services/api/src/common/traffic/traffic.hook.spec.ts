import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';

import { TrafficCounter } from './traffic.helpers.js';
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
    expect((await app.inject({ url: '/landing/sitemap' })).statusCode).toBe(200);
  });
});
