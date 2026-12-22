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
  isStoreLocked: false,
  session: 0,
  /** the next write waits for this */
  heldWrite: undefined as Promise<void> | undefined,
}));
const server = vi.hoisted(() => ({
  /** each account's phone token */
  registered: new Map<string, string>(),
  attempts: new Set<string>(),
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
vi.mock('@/utils/services/session.services', () => ({
  SessionServices: { currentSession: () => phone.session },
}));
vi.mock('@/utils/services/storage.services', () => ({
  StorageServices: {
    get: async (key: string) => phone.store.get(key),
    set: async (key: string, value: unknown) => {
      const wait = phone.heldWrite;
      phone.heldWrite = undefined;
      await wait;
      return !phone.isStoreFull && !!phone.store.set(key, value);
    },
    delete: async (key: string) => {
      if (!phone.isStoreLocked) phone.store.delete(key);
      return !phone.isStoreLocked;
    },
  },
}));
vi.mock('@/api/services/push/push.service', () => {
  const call = async <T,>(name: string, run: () => T): Promise<T> => {
    server.log.push(name);
    const wait = server.held;
    server.held = undefined;
    await wait;
    if (server.isOffline) throw new Error('offline');
    return run();
  };
  const put = (user: string, token: string) => {
    server.registered.forEach((other, id) => other === token && server.registered.delete(id));
    server.registered.set(user, token);
  };
  const renew = (token: string, previousTokens: string[]) => {
    const user = phone.user as string;
    const registered = [token, ...previousTokens].includes(server.registered.get(user) ?? 'none');
    if (registered) put(user, token);
    return { registered };
  };
  return {
    setPushToken: ({ token, attemptId, previousTokens }: { token: string; attemptId: string; previousTokens: string[] }) =>
      call('set', () => {
        if (server.attempts.has(attemptId)) return renew(token, previousTokens);
        server.attempts.add(attemptId);
        put(phone.user as string, token);
        return { registered: true };
      }),
    renewPushToken: ({ token, previousTokens }: { token: string; previousTokens: string[] }) =>
      call('renew', () => renew(token, previousTokens)),
    withdrawPush: ({ attemptId }: { attemptId: string }) => call('withdraw', () => void server.attempts.add(attemptId)),
    removePushToken: ({ userId, token }: { userId: string; token: string }) =>
      call(`remove ${userId}`, () => void (server.registered.get(userId) === token && server.registered.delete(userId))),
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
    phone.session += 1;
    await act(async () => app?.update(tree()));
    await settle();
  };
  const registered = () => [...server.registered.keys()];
  /** signs in with notifications on, which registers; `start` alone is a launch */
  const arrive = async () => {
    phone.user = undefined;
    await start();
    await signIn('ana');
  };

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    phone.user = 'ana';
    phone.isProfileMissing = false;
    phone.isStoreFull = false;
    phone.isStoreLocked = false;
    phone.heldWrite = undefined;
    phone.store = new Map<string, unknown>([['smetka.push', 'on']]);
    phone.getToken = async () => ({ status: 'ok', token: TOKEN });
    server.registered.clear();
    server.attempts.clear();
    server.isOffline = false;
    server.held = undefined;
    server.log = [];
  });
  afterEach(async () => {
    await act(async () => app?.unmount());
  });

  it.each(['a restart', 'coming back to the app'])('a removal that failed is done after %s', async (when) => {
    await arrive();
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
    server.registered.set('ana', TOKEN);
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
    server.registered.set('ana', TOKEN);
    phone.store.set('smetka.push', 'off');
    await start();
    expect(registered()).toEqual([]);
  });

  it.each(['Off', 'a sign-out'])('nothing is registered that the phone could not note, so %s leaves none', async (how) => {
    phone.isStoreFull = true;
    await arrive();
    expect(server.log).not.toContain('set');
    // registered before by the old app, though
    server.registered.set('ana', TOKEN);
    phone.isStoreFull = false;
    if (how === 'Off') await act(() => push.setOn(false));
    else await signIn(undefined);
    await settle();
    expect(registered()).toEqual([]);
  });

  it('a slow write before the request never registers the next account', async () => {
    let written = () => undefined as void;
    phone.store.set('smetka.push.registrations', []);
    phone.heldWrite = new Promise((resolve) => (written = () => resolve()));
    await arrive();
    expect(phone.heldWrite).toBeUndefined();
    phone.getToken = async () => ({ status: 'unavailable' });
    await signIn(undefined);
    await signIn('bo');
    written();
    await settle();
    expect(server.log).not.toContain('set');
    await act(() => push.setOn(false));
    await settle();
    expect(registered()).toEqual([]);
  });

  it('nor when the switch is newer than the last render', async () => {
    let written = () => undefined as void;
    phone.heldWrite = new Promise((resolve) => (written = () => resolve()));
    phone.store.set('smetka.push.registrations', []);
    await arrive();
    phone.session += 1;
    phone.user = 'bo';
    written();
    await settle();
    expect(server.log).not.toContain('set');
  });

  it('a new phone token noted but never sent keeps the old registration removable', async () => {
    const old = { userId: 'ana', token: 'ExponentPushToken[old]' };
    phone.store.set('smetka.push.registrations', [old]);
    server.registered.set('ana', old.token);
    server.isOffline = true;
    await start();
    expect(phone.store.get('smetka.push.registrations')).toEqual([old, { userId: 'ana', token: TOKEN }]);
    server.isOffline = false;
    await restart();
    expect(phone.store.get('smetka.push.registrations')).toEqual([{ userId: 'ana', token: TOKEN }]);
    expect(server.registered.get('ana')).toBe(TOKEN);
  });

  it('Off that could not be written stays off after a restart', async () => {
    await arrive();
    phone.isStoreFull = true;
    await act(() => push.setOn(false));
    await settle();
    expect(push.isNotSaved).toBe(false);
    phone.isStoreFull = false;
    await restart();
    expect(push.isOn).toBe(false);
    expect(registered()).toEqual([]);
  });

  it.each(['a tap', 'coming back to the app'])('says when Off could not be stored at all, and stores it after %s', async (how) => {
    await arrive();
    phone.isStoreFull = true;
    phone.isStoreLocked = true;
    await act(() => push.setOn(false));
    await settle();
    expect(push).toMatchObject({ isOn: false, isNotSaved: true });
    phone.isStoreFull = false;
    phone.isStoreLocked = false;
    if (how === 'a tap') await act(async () => push.retrySave());
    else await back();
    await settle();
    expect(push.isNotSaved).toBe(false);
    await restart();
    expect(push.isOn).toBe(false);
    expect(registered()).toEqual([]);
  });

  it('Off the phone could not store at all holds after a restart, also with a full store', async () => {
    await arrive();
    phone.isStoreFull = true;
    phone.isStoreLocked = true;
    await act(() => push.setOn(false));
    await settle();
    expect(phone.store.get('smetka.push')).toBe('on');
    await restart();
    expect(push.isOn).toBe(false);
    expect(registered()).toEqual([]);
    phone.isStoreFull = false;
    phone.isStoreLocked = false;
    await restart();
    expect(push.isOn).toBe(false);
    expect(phone.store.get('smetka.push')).toBe('off');
    expect(registered()).toEqual([]);
  });

  it('a launch renews what is there and leaves it on', async () => {
    await arrive();
    server.log = [];
    await restart();
    expect(server.log).toEqual(['renew']);
    expect(push.isOn).toBe(true);
    expect(registered()).toEqual(['ana']);
  });

  it('another phone that took over turns this one off, and stays registered', async () => {
    await arrive();
    server.registered.set('ana', 'ExponentPushToken[other]');
    await restart();
    expect(push.isOn).toBe(false);
    expect(server.registered.get('ana')).toBe('ExponentPushToken[other]');
  });

  it('a launch that cannot reach the server changes nothing', async () => {
    await arrive();
    server.isOffline = true;
    await restart();
    expect(push.isOn).toBe(true);
    server.isOffline = false;
    await restart();
    expect(push.isOn).toBe(true);
    expect(registered()).toEqual(['ana']);
  });

  it('a sign-in whose registration failed is registered at the next launch', async () => {
    phone.user = undefined;
    await start();
    server.isOffline = true;
    await signIn('ana');
    expect(registered()).toEqual([]);
    server.isOffline = false;
    await restart();
    expect(push.isOn).toBe(true);
    expect(registered()).toEqual(['ana']);
  });

  it.each(['registered', 'never reached the server'])(
    'Off holds although the phone could not note it nor the confirmation (%s)',
    async (how) => {
      const answer = hold();
      await arrive();
      phone.isStoreFull = true;
      phone.isStoreLocked = true;
      server.isOffline = how !== 'registered';
      answer();
      await settle();
      expect(registered()).toEqual(how === 'registered' ? ['ana'] : []);
      server.isOffline = false;
      await act(() => push.setOn(false));
      await settle();
      expect(registered()).toEqual([]);
      phone.isStoreFull = false;
      phone.isStoreLocked = false;
      await restart();
      expect(push.isOn).toBe(false);
      expect(registered()).toEqual([]);
      // and it can still be turned on
      await act(() => push.setOn(true));
      await settle();
      expect(registered()).toEqual(['ana']);
    },
  );

  it.each(['a restart', 'coming back to the app'])("a sign-in without the phone's token yet registers after %s", async (when) => {
    const find = phone.getToken;
    phone.getToken = async () => ({ status: 'unavailable' });
    await arrive();
    expect(push.isOn).toBe(true);
    phone.getToken = find;
    if (when === 'a restart') await restart();
    else await back();
    expect(push.isOn).toBe(true);
    expect(registered()).toEqual(['ana']);
    // once: after that it's only renewed
    server.log = [];
    await back();
    expect(server.log).toEqual([]);
  });

  it.each(['Off', 'a sign-out'])("a sign-in without the phone's token yet is forgotten on %s", async (how) => {
    const find = phone.getToken;
    phone.getToken = async () => ({ status: 'unavailable' });
    await arrive();
    // the Off can't be stored either
    phone.isStoreFull = phone.isStoreLocked = how === 'Off';
    if (how === 'Off') await act(() => push.setOn(false));
    else await signIn(undefined);
    await settle();
    phone.isStoreFull = phone.isStoreLocked = false;
    phone.getToken = find;
    await restart();
    expect(registered()).toEqual([]);
    if (how === 'Off') expect(push.isOn).toBe(false);
  });

  it.each([
    ['still there: it moves to the new one', TOKEN, 'ExponentPushToken[new]', true],
    ['taken off since: it stays off', undefined, undefined, false],
    ["another phone's: it is left alone", 'ExponentPushToken[other]', 'ExponentPushToken[other]', false],
  ])("the phone's token changed before a registration was confirmed, and the old one is %s", async (_, before, after, isOn) => {
    const answer = hold();
    await arrive();
    phone.isStoreFull = true;
    answer();
    await settle();
    phone.isStoreFull = false;
    if (before) server.registered.set('ana', before);
    else server.registered.clear();
    phone.getToken = async () => ({ status: 'ok', token: 'ExponentPushToken[new]' });
    await restart();
    expect(push.isOn).toBe(isOn);
    expect(server.registered.get('ana')).toBe(after);
    await act(() => push.setOn(false));
    await settle();
    expect(server.registered.get('ana')).toBe(isOn ? undefined : after);
    expect(phone.store.get('smetka.push.registrations')).toEqual([]);
  });

  it('every token the phone had is tried, when it changed more than once', async () => {
    const noted = ['a', 'b', 'c'].map((id) => ({ userId: 'ana', token: `ExponentPushToken[${id}]` }));
    phone.store.set('smetka.push.registrations', noted);
    server.registered.set('ana', noted[1].token);
    await start();
    expect(push.isOn).toBe(true);
    expect(server.registered.get('ana')).toBe(TOKEN);
  });

  it('switched off and on during a slow renewal ends on', async () => {
    await arrive();
    server.registered.clear();
    const answer = hold();
    await restart();
    let done: Promise<void> | undefined;
    await act(async () => {
      await push.setOn(false);
      done = push.setOn(true);
    });
    answer();
    await act(async () => done);
    await settle();
    expect(push.isOn).toBe(true);
    expect(registered()).toEqual(['ana']);
  });

  it('a full store after the server registered it loses nothing', async () => {
    const answer = hold();
    await arrive();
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
    await arrive();
    await act(() => push.setOn(false));
    await settle();
    answer();
    await settle();
    expect(server.log).not.toContain('set');
    expect(registered()).toEqual([]);
  });

  it('Off during a slow registration still wins', async () => {
    const answer = hold();
    await arrive();
    expect(server.log).toEqual(['set']);
    await act(() => push.setOn(false));
    answer();
    await settle();
    expect(server.log).toEqual(['set', 'remove ana']);
    expect(registered()).toEqual([]);
  });

  it('signing out takes the account off without holding anything up, also offline', async () => {
    await arrive();
    server.isOffline = true;
    await signIn(undefined);
    expect(registered()).toEqual(['ana']);
    server.isOffline = false;
    await restart();
    expect(registered()).toEqual([]);
  });

  it("the last account's late removal leaves the next one registered", async () => {
    await arrive();
    const answer = hold();
    await signIn(undefined);
    await signIn('bo');
    answer();
    await settle();
    expect(registered()).toEqual(['bo']);
    expect(phone.store.get('smetka.push.registrations')).toEqual([{ userId: 'bo', token: TOKEN }]);
  });

  it("an account whose profile didn't load keeps its notifications", async () => {
    await arrive();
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
