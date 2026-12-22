import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IPushContextValue } from './Push.context.types';
import { PushProvider } from './Push.context.provider';
import { usePush } from './usePush.hook';

// The real provider against a fake server: which accounts it would send this
// phone notifications for, when requests are slow, lost or out of order

const TOKEN = 'ExponentPushToken[phone]';

const phone = vi.hoisted(() => ({
  user: undefined as string | undefined,
  isProfileMissing: false,
  store: new Map<string, unknown>(),
  onActive: new Set<(state: string) => void>(),
  getToken: async (): Promise<unknown> => undefined,
  isStoreFull: false,
}));
const server = vi.hoisted(() => ({
  registered: new Set<string>(),
  isOffline: false,
  /** the next call's answer (or its failure) waits for this */
  held: undefined as Promise<void> | undefined,
  log: [] as string[],
}));

vi.mock('expo-notifications', () => ({ useLastNotificationResponse: () => undefined }));
vi.mock('expo-router', () => ({ router: {} }));
vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, listener: (state: string) => void) => {
      phone.onActive.add(listener);
      return { remove: () => phone.onActive.delete(listener) };
    },
  },
}));
vi.mock('@/context/locale/useLocale.hook', () => ({ useLocale: () => ({ locale: 'en' }) }));
vi.mock('@/context/auth/useAuth.hook', () => ({
  useAuth: () => ({
    isHydrated: true,
    accessToken: phone.user && `token-${phone.user}`,
    user: phone.user && !phone.isProfileMissing ? { id: phone.user } : undefined,
  }),
}));
vi.mock('@/utils/services/push.services', () => ({
  PushTokenResultEnum: { Ok: 'ok', Denied: 'denied' },
  PushServices: { getToken: () => phone.getToken() },
}));
vi.mock('@/utils/services/storage.services', () => ({
  StorageServices: {
    get: async (key: string) => phone.store.get(key),
    set: async (key: string, value: unknown) => !phone.isStoreFull && !!phone.store.set(key, value),
    delete: async (key: string) => void phone.store.delete(key),
  },
}));
vi.mock('@/api/services/push/push.service', () => {
  const call = async (name: string, run: () => void) => {
    server.log.push(name);
    const wait = server.held;
    server.held = undefined;
    await wait;
    if (server.isOffline) throw new Error('offline');
    run();
  };
  return {
    setPushToken: () =>
      call('set', () => {
        server.registered.clear();
        server.registered.add(phone.user as string);
      }),
    removePushToken: ({ userId }: { userId: string }) => call(`remove ${userId}`, () => server.registered.delete(userId)),
  };
});

const hold = () => {
  let release = () => undefined as void;
  server.held = new Promise((resolve) => (release = () => resolve()));
  return () => release();
};

describe('PushProvider', () => {
  let push: IPushContextValue;
  let app: ReactTestRenderer | undefined;
  const Probe = () => {
    push = usePush();
    return null;
  };
  // a new element each time, or React would skip the render
  const tree = () => (
    <PushProvider>
      <Probe />
    </PushProvider>
  );
  const settle = () => act(() => new Promise<void>((resolve) => void setTimeout(resolve, 5)));
  const start = async () => {
    await act(async () => void (app = create(tree())));
    await settle();
  };
  const restart = async () => {
    await act(async () => app?.unmount());
    await start();
  };
  const signIn = async (user: string | undefined) => {
    phone.user = user;
    await act(async () => app?.update(tree()));
    await settle();
  };
  const registered = () => [...server.registered];

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    phone.user = 'ana';
    phone.isProfileMissing = false;
    phone.isStoreFull = false;
    phone.store = new Map<string, unknown>([['smetka.push', 'on']]);
    phone.getToken = async () => ({ status: 'ok', token: TOKEN });
    server.registered.clear();
    server.isOffline = false;
    server.held = undefined;
    server.log = [];
  });
  afterEach(async () => {
    await act(async () => app?.unmount());
  });

  it.each(['a restart', 'coming back to the app'])('a removal that failed is done after %s', async (when) => {
    await start();
    expect(registered()).toEqual(['ana']);
    server.isOffline = true;
    await act(() => push.setOn(false));
    await settle();
    expect(push.isOn).toBe(false);
    expect(registered()).toEqual(['ana']);
    server.isOffline = false;
    if (when === 'a restart') await restart();
    else await act(async () => phone.onActive.forEach((listener) => listener('active')));
    await settle();
    expect(registered()).toEqual([]);
  });

  const back = async () => {
    await act(async () => phone.onActive.forEach((listener) => listener('active')));
    await settle();
  };

  it.each(['Off', 'a sign-out'])('an app updated from before the list is still taken off by %s', async (how) => {
    server.registered.add('ana');
    phone.getToken = async () => ({ status: 'unavailable' });
    await start();
    if (how === 'Off') await act(() => push.setOn(false));
    else await signIn(undefined);
    await settle();
    expect(registered()).toEqual(['ana']);
    await restart();
    phone.getToken = async () => ({ status: 'ok', token: TOKEN });
    await back();
    expect(registered()).toEqual([]);
    server.log = [];
    await back();
    expect(server.log).toEqual([]);
  });

  it('an update with Off saved takes off what the old app could not', async () => {
    server.registered.add('ana');
    phone.store.set('smetka.push', 'off');
    await start();
    expect(registered()).toEqual([]);
  });

  it.each(['Off', 'a sign-out'])('nothing is registered that the phone could not note, so %s leaves none', async (how) => {
    phone.isStoreFull = true;
    await start();
    expect(server.log).not.toContain('set');
    // registered before by the old app, though
    server.registered.add('ana');
    phone.isStoreFull = false;
    if (how === 'Off') await act(() => push.setOn(false));
    else await signIn(undefined);
    await settle();
    expect(registered()).toEqual([]);
  });

  it('a full store after the server registered it loses nothing', async () => {
    const answer = hold();
    await start();
    phone.isStoreFull = true;
    answer();
    await settle();
    expect(registered()).toEqual(['ana']);
    phone.isStoreFull = false;
    await act(() => push.setOn(false));
    await settle();
    expect(registered()).toEqual([]);
  });

  it('a phone token that comes after Off is never registered', async () => {
    let answer = () => undefined as void;
    phone.getToken = () => new Promise((resolve) => (answer = () => resolve({ status: 'ok', token: TOKEN })));
    await start();
    await act(() => push.setOn(false));
    await settle();
    answer();
    await settle();
    expect(server.log).not.toContain('set');
    expect(registered()).toEqual([]);
  });

  it('Off during a slow registration still wins', async () => {
    const answer = hold();
    await start();
    expect(server.log).toEqual(['set']);
    await act(() => push.setOn(false));
    answer();
    await settle();
    expect(server.log).toEqual(['set', 'remove ana']);
    expect(registered()).toEqual([]);
  });

  it('signing out takes the account off without holding anything up, also offline', async () => {
    await start();
    server.isOffline = true;
    await signIn(undefined);
    expect(registered()).toEqual(['ana']);
    server.isOffline = false;
    await restart();
    expect(registered()).toEqual([]);
  });

  it("the last account's late removal leaves the next one registered", async () => {
    await start();
    const answer = hold();
    await signIn(undefined);
    await signIn('bo');
    answer();
    await settle();
    expect(registered()).toEqual(['bo']);
    expect(phone.store.get('smetka.push.registrations')).toEqual([{ userId: 'bo', token: TOKEN }]);
  });

  it("an account whose profile didn't load keeps its notifications", async () => {
    await start();
    phone.isProfileMissing = true;
    await restart();
    expect(registered()).toEqual(['ana']);
  });

  it('turning on: kept when registered, off again when it fails', async () => {
    phone.store.set('smetka.push', 'off');
    await start();
    expect(registered()).toEqual([]);
    server.isOffline = true;
    await act(() => push.setOn(true));
    expect(push.isOn).toBe(false);
    server.isOffline = false;
    await act(() => push.setOn(true));
    await settle();
    expect(push.isOn).toBe(true);
    expect(push.isBusy).toBe(false);
    expect(registered()).toEqual(['ana']);
  });
});
