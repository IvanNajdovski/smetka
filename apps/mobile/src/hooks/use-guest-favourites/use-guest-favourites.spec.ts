import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => new Map<string, unknown>());
const disk = vi.hoisted(() => ({ isFull: false }));
vi.mock('@/utils/services/storage.services', () => ({
  StorageServices: {
    get: async (key: string) => store.get(key),
    set: async (key: string, value: unknown) => {
      if (disk.isFull) return false;
      store.set(key, value);
      return true;
    },
    delete: async (key: string) => void store.delete(key),
  },
}));

const GUEST = 'smetka.favourites.v1';
const milk = { id: 'milk', name: 'Млеко' };
const bread = { id: 'bread', name: 'Леб' };
const active = () => false;

describe('moveGuestFavourites', () => {
  let move: typeof import('./use-guest-favourites.hook').moveGuestFavourites;

  beforeEach(async () => {
    store.clear();
    disk.isFull = false;
    store.set(GUEST, [milk, bread]);
    vi.resetModules(); // the hook keeps the favourites in memory
    ({ moveGuestFavourites: move } = await import('./use-guest-favourites.hook'));
  });

  it('follows them all and forgets them', async () => {
    const follow = vi.fn().mockResolvedValue(undefined);
    expect(await move('a', follow, active)).toBe(2);
    expect(store.size).toBe(0);
  });

  it('keeps a failed one for the same account only, and retries just that one', async () => {
    const follow = vi.fn(async (id: string) => {
      if (id === 'bread') throw new Error('offline');
    });
    expect(await move('a', follow, active)).toBe(1);
    expect(store.has(GUEST)).toBe(false);

    const other = vi.fn().mockResolvedValue(undefined);
    expect(await move('b', other, active)).toBe(0);
    expect(other).not.toHaveBeenCalled();

    const retry = vi.fn().mockResolvedValue(undefined);
    expect(await move('a', retry, active)).toBe(1);
    expect(retry.mock.calls).toEqual([['bread']]);
    expect(store.size).toBe(0);
  });

  it('keeps the guest copy when the account copy cannot be written', async () => {
    disk.isFull = true; // writes fail, deletes still work
    expect(await move('a', vi.fn().mockRejectedValue(new Error('offline')), active)).toBe(0);
    expect(store.get(GUEST)).toEqual([milk, bread]);

    const retry = vi.fn().mockResolvedValue(undefined);
    expect(await move('a', retry, active)).toBe(2);
    expect(store.size).toBe(0);
  });

  it('gives up on a product that no longer exists', async () => {
    const { ApiError } = await import('@smetka/api-client');
    const follow = vi.fn().mockRejectedValue(new ApiError(404, 'Gold product not found'));
    expect(await move('a', follow, active)).toBe(0);
    expect(store.size).toBe(0);
  });

  it('touches nothing once the account has signed out', async () => {
    const follow = vi.fn();
    expect(await move('a', follow, () => true)).toBe(0);
    expect(follow).not.toHaveBeenCalled();
    expect(store.get(GUEST)).toEqual([milk, bread]);
  });
});
