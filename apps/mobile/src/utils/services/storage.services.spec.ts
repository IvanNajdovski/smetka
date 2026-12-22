import { beforeEach, describe, expect, it, vi } from 'vitest';

import { StorageServices } from './storage.services';

const store = vi.hoisted(() => new Map<string, string>());
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => store.get(key) ?? null,
    setItem: async (key: string, value: string) => void store.set(key, value),
    removeItem: async (key: string) => void store.delete(key),
    getAllKeys: async () => [...store.keys()],
  },
}));

describe('StorageServices.closeAccount', () => {
  beforeEach(() => store.clear());

  it('removes what is kept under the account, and nothing else', async () => {
    for (const key of ['smetka.list.unsaved.ana', 'smetka.shop.draft.ana', 'smetka.shop.draft.bo', 'smetka.locale'])
      await StorageServices.set(key, 1);
    await StorageServices.closeAccount('ana');
    expect([...store.keys()]).toEqual(['smetka.shop.draft.bo', 'smetka.locale']);
  });

  it('keeps out what the sign-out writes after', async () => {
    await StorageServices.closeAccount('ana');
    await StorageServices.set('smetka.list.unsaved.ana', { A: 1 });
    await StorageServices.set('smetka.list.unsaved.bo', { B: 1 });
    expect([...store.keys()]).toEqual(['smetka.list.unsaved.bo']);
  });
});
