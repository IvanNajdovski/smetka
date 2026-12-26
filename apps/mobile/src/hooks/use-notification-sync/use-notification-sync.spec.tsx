import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useNotificationSync } from './use-notification-sync.hook';

const phone = vi.hoisted(() => ({
  user: undefined as string | undefined,
  response: undefined as unknown,
  received: new Set<() => void>(),
  active: new Set<(state: string) => void>(),
}));
const api = vi.hoisted(() => ({ items: [] as unknown[], read: [] as unknown[] }));

vi.mock('expo-notifications', () => ({
  useLastNotificationResponse: () => phone.response,
  addNotificationReceivedListener: (listener: () => void) => {
    phone.received.add(listener);
    return { remove: () => phone.received.delete(listener) };
  },
}));
vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, listener: (state: string) => void) => {
      phone.active.add(listener);
      return { remove: () => phone.active.delete(listener) };
    },
  },
}));
vi.mock('@/context/auth/useAuth.hook', () => ({
  useAuth: () => ({ isAuthenticated: !!phone.user, user: phone.user ? { id: phone.user } : undefined }),
}));
vi.mock('@/api/services/notifications/notifications.service', () => ({
  getNotifications: async () => ({ items: api.items, more: false, unread: api.items.length }),
  markNotificationsRead: async (input: unknown) => void api.read.push(input),
}));

const Probe = () => {
  useNotificationSync();
  return null;
};
let tree: ReactTestRenderer | undefined;
let client: QueryClient;
const draw = () => (
  <QueryClientProvider client={client}>
    <Probe />
  </QueryClientProvider>
);
const render = () =>
  act(async () => {
    if (tree) tree.update(draw());
    else tree = create(draw());
  });
const tap = (identifier: string, url: string) => ({
  notification: { date: Date.parse('2026-12-25T15:30:00Z'), request: { identifier, content: { data: { url } } } },
});
const entry = (id: string, target: string, day = '2026-12-25', read = false) => ({ id, target, day, read });

beforeEach(() => {
  client = new QueryClient();
  phone.user = 'ana';
  phone.response = undefined;
  api.items = [];
  api.read = [];
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
});

describe('useNotificationSync', () => {
  it("marks only the tapped push's own entry read, once", async () => {
    api.items = [
      entry('4', '/products/a'),
      entry('3', '/products/b'),
      entry('2', '/products/a', '2026-12-22'),
      entry('1', '/products/a', '2026-12-25', true),
    ];
    phone.response = tap('n1', '/products/a');
    await render();
    await render();
    expect(api.read).toEqual([{ id: '4' }]);
  });

  it('waits for the account when the tap opened the app', async () => {
    api.items = [entry('4', '/products/a')];
    phone.user = undefined;
    phone.response = tap('n1', '/products/a');
    await render();
    expect(api.read).toEqual([]);
    phone.user = 'ana';
    await render();
    expect(api.read).toEqual([{ id: '4' }]);
  });

  it('asks for the inbox again when a push arrives or the app comes back, and stops signed out', async () => {
    const refresh = vi.spyOn(client, 'invalidateQueries');
    await render();
    phone.received.forEach((listener) => listener());
    phone.active.forEach((listener) => listener('background'));
    phone.active.forEach((listener) => listener('active'));
    expect(refresh).toHaveBeenCalledTimes(2);
    phone.user = undefined;
    await render();
    expect([phone.received.size, phone.active.size]).toEqual([0, 0]);
  });
});
