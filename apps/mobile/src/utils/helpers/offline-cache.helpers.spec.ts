import { QueryClient, dehydrate, hydrate, type QueryKey } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import { isKeptOffline, OFFLINE_MAX_AGE_MS, pickKept } from './offline-cache.helpers';

const NOW = Date.UTC(2026, 11, 22);
const kept = (client: QueryClient, maxChars?: number) =>
  pickKept(dehydrate(client, { shouldDehydrateQuery: isKeptOffline }).queries, NOW, maxChars);
const clientWith = (...entries: [QueryKey, unknown, number?][]) => {
  const client = new QueryClient();
  for (const [key, data, age = 0] of entries) client.setQueryData(key, data, { updatedAt: NOW - age });
  return client;
};
const keys = (client: QueryClient, maxChars?: number) => kept(client, maxChars).map((q) => q.queryKey[0]);

describe('what the phone keeps', () => {
  it('keeps the account and prices, not receipts, searches, long lists or a guest\'s settings', () => {
    const client = clientWith(
      [['me'], { id: 'ana' }],
      [['deals', 'page', 'all', 12], { pages: [1] }],
      [['deals', 'page', 'all', 24], { pages: [1, 2] }],
      [['products', 'page', { q: 'milk' }], { pages: [1] }],
      [['receipts', 'list'], {}],
      [['spending'], {}],
      [['user-settings', 'guest'], {}],
    );
    expect(kept(client).map((q) => q.queryKey)).toEqual([['me'], ['deals', 'page', 'all', 12]]);
  });

  it('drops old prices, never the account', () => {
    expect(keys(clientWith([['me'], {}, OFFLINE_MAX_AGE_MS * 5], [['chains'], {}, OFFLINE_MAX_AGE_MS]))).toEqual(['me']);
  });

  it('puts the account and the plan first when there is no room for all', () => {
    const big = 'x'.repeat(400);
    const client = clientWith([['chains'], big], [['shop', 'plan', {}], big, 5000], [['me'], big, 9000]);
    expect(keys(client, 1500)).toEqual(['me', 'shop']);
  });

  it('keeps an answer whose refresh failed, and gives it back as an answer', async () => {
    const client = clientWith([['shop', 'plan', { items: [] }], { stores: [] }]);
    await client
      .fetchQuery({ queryKey: ['shop', 'plan', { items: [] }], queryFn: () => Promise.reject(new TypeError('Network')) })
      .catch(() => undefined);
    const next = new QueryClient();
    hydrate(next, { mutations: [], queries: JSON.parse(JSON.stringify(kept(client))) });
    expect(next.getQueryState(['shop', 'plan', { items: [] }])).toMatchObject({
      status: 'success', error: null, data: { stores: [] }, dataUpdatedAt: NOW,
    });
  });
});
