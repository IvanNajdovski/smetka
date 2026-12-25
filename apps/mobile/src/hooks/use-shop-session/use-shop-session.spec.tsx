import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { IShopSession } from './use-shop-session.types';
import { useShopSession } from './use-shop-session.hook';

// Dropping and picking lists on Shopping's first step, before and during a trip

const account = vi.hoisted(() => ({
  trip: undefined as unknown,
  organize: undefined as unknown as (input: unknown) => Promise<string>,
  deleteList: undefined as unknown as (id: string) => Promise<void>,
}));

const line = (id: string) => ({ id, name: id, qty: 1, checked: false, addedAt: 1 });
const week = { id: 'week', name: 'Week', items: [line('milk')], updatedAt: '' };
const party = { id: 'party', name: 'Party', items: [line('eggs'), line('salt')], updatedAt: '' };
const lists = [week, party];
const user = { id: 'ana' };

vi.mock('use-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@/context/auth/useAuth.hook', () => ({
  useAuth: () => ({ user, isHydrated: true, accessToken: 'token' }),
}));
vi.mock('@/context/shopping-list/useShoppingList.hook', () => ({
  useShoppingList: () => ({
    lists,
    trip: account.trip,
    organize: account.organize,
    deleteList: account.deleteList,
    isHydrated: true,
    isSaved: true,
    saveState: 'saved',
    currentListId: 'week',
    items: [],
  }),
}));
vi.mock('@/utils/services/storage.services', () => ({
  StorageServices: { get: async () => undefined, set: async () => true, delete: async () => undefined },
}));

let app: ReactTestRenderer;
let session: IShopSession;
const Probe = () => {
  // eslint-disable-next-line react-hooks/globals
  session = useShopSession();
  return null;
};
const open = () => act(async () => void (app = create(<Probe />)));
const picked = () => session.sources.filter((s) => s.isPicked).map((s) => s.id);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  account.trip = undefined;
  account.organize = vi.fn(async () => 'trip');
  account.deleteList = vi.fn(async () => undefined);
});
afterEach(() => act(async () => app.unmount()));

it('before a trip, a list comes off and goes back on', async () => {
  await open();
  expect(picked()).toEqual(['week']);
  await act(async () => void (await session.toggleSource('week')));
  expect(picked()).toEqual([]);
  expect(session.items).toEqual([]);
  await act(async () => void (await session.toggleSource('party')));
  expect(session.items.map((i) => i.id)).toEqual(['eggs', 'salt']);
  expect(account.organize).not.toHaveBeenCalled();
});

it('during a trip every list shows, and one can be dropped or picked', async () => {
  account.trip = {
    id: 'trip',
    items: [line('milk'), line('old')],
    tripSources: [
      { id: 'week', name: 'Week', lines: [{ id: 'milk', qty: 1, addedAt: 1 }] },
      { id: 'gone', name: 'Deleted', lines: [{ id: 'old', qty: 1, addedAt: 1 }] },
    ],
  };
  await open();
  expect(session.sources.map((s) => [s.id, s.count, s.isPicked])).toEqual([
    ['week', 1, true],
    ['party', 2, false],
    ['gone', 1, true],
  ]);
  const lines = [line('milk'), line('old')].map(({ id, qty, checked, addedAt }) => ({ id, qty, checked, addedAt }));
  await act(async () => expect(await session.toggleSource('week')).toBe(true));
  expect(account.organize).toHaveBeenLastCalledWith({ mode: 'relist', sources: [{ id: 'trip', lines }], listIds: ['gone'] });
  await act(async () => expect(await session.toggleSource('party')).toBe(true));
  expect(account.organize).toHaveBeenLastCalledWith({
    mode: 'relist',
    sources: [{ id: 'trip', lines }],
    listIds: ['week', 'gone', 'party'],
  });
  account.organize = vi.fn(async () => Promise.reject(new Error('offline')));
  await act(async () => app.update(<Probe />));
  await act(async () => expect(await session.toggleSource('week')).toBe(false));
  expect(session.isBusy).toBe(false);
});

it('Clear unpicks every list and takes every product off, with nothing left out', async () => {
  await open();
  await act(async () => void (await session.toggleSource('party')));
  await act(async () => session.remove('eggs'));
  await act(async () => session.setBudget(500));
  await act(async () => expect(await session.clear()).toBe(true));
  expect([picked(), session.items, session.removed, session.budget]).toEqual([[], [], [], 500]);
  // the lists themselves are untouched
  expect(account.organize).not.toHaveBeenCalled();
  expect(account.deleteList).not.toHaveBeenCalled();
});

it('Clear ends a trip, and says when it could not', async () => {
  account.trip = { id: 'trip', items: [line('milk')], tripSources: [{ id: 'week', name: 'Week', lines: [] }] };
  await open();
  await act(async () => expect(await session.clear()).toBe(true));
  expect(account.deleteList).toHaveBeenCalledExactlyOnceWith('trip');
  account.trip = undefined;
  await act(async () => app.update(<Probe />));
  expect([picked(), session.items]).toEqual([[], []]);

  account.trip = { id: 'trip', items: [line('milk')], tripSources: [] };
  account.deleteList = vi.fn(async () => Promise.reject(new Error('offline')));
  await act(async () => app.update(<Probe />));
  await act(async () => expect(await session.clear()).toBe(false));
  expect(session.isBusy).toBe(false);
});
