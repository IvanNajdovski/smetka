import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiClient } from '@/api/api-client';

import { getListProducts } from './landing.service';

vi.mock('@/api/api-client', () => ({ apiClient: { getLandingProducts: vi.fn() } }));

describe('getListProducts', () => {
  const getLandingProducts = vi.mocked(apiClient.getLandingProducts);
  beforeEach(() => {
    getLandingProducts.mockReset();
    // the API's page: at most `pageSize` of the ids asked for
    getLandingProducts.mockImplementation(async (query) => {
      const items = (query?.ids ?? '').split(',').slice(0, query?.pageSize);
      return { items: items.map((goldProductId) => ({ goldProductId })) } as never;
    });
  });

  it('gets every product of a list longer than one page', async () => {
    const ids = Array.from({ length: 125 }, (_, i) => `p${i}`);
    const { items } = await getListProducts([...ids, 'p0']);
    expect(items.map((item) => item.goldProductId)).toEqual(ids);
    expect(getLandingProducts).toHaveBeenCalledTimes(3);
  });

  it('fails when a part fails: a price left out would look like none', async () => {
    getLandingProducts.mockRejectedValueOnce(new Error('offline'));
    await expect(getListProducts(Array.from({ length: 61 }, (_, i) => `p${i}`))).rejects.toThrow('offline');
  });
});
