import type { IShopPrefs, IUserSettings } from '@smetka/shared-types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { shopPlacePatch } from '@/utils/helpers/shop-place.helpers';

import { useShopPrefs } from './use-shop-prefs.hook';

// The real settings query and hook against a fake account whose API replaces
// `shop` whole, as services/api does

const account = vi.hoisted(() => ({
  userId: 'ana',
  session: 0,
  saved: {} as Record<string, unknown>,
  alerts: [] as string[],
  get: undefined as unknown,
  patch: undefined as unknown,
}));

vi.mock('react-native', () => ({ Alert: { alert: (message: string) => account.alerts.push(message) } }));
vi.mock('expo-router', () => ({ useFocusEffect: () => undefined }));
vi.mock('use-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@/context/auth/useAuth.hook', () => ({
  useAuth: () => ({ user: { id: account.userId }, isHydrated: true, accessToken: 'token' }),
}));
vi.mock('@/utils/services/session.services', () => ({
  SessionServices: { currentSession: () => account.session },
}));
vi.mock('@/utils/services/storage.services', () => ({ StorageServices: {} }));
vi.mock('@/api/api-client', () => ({
  apiClient: {
    getUserSettings: () => (account.get as () => Promise<unknown>)(),
    updateUserSettings: (input: object) => (account.patch as (input: object) => Promise<unknown>)(input),
  },
}));

const full: IShopPrefs = { place: { town: 'Битола' }, maxKm: 3, excludedChainIds: ['x'] };
const tick = (ms = 5) => act(() => new Promise<void>((resolve) => void setTimeout(resolve, ms)));

describe('useShopPrefs', () => {
  let shopping: ReturnType<typeof useShopPrefs>;
  let home: ReturnType<typeof useUserSettings>;
  let app: ReactTestRenderer;
  let client: QueryClient;
  const Screens = () => {
    shopping = useShopPrefs();
    home = useUserSettings();
    return null;
  };
  const tree = () => (
    <QueryClientProvider client={client}>
      <Screens />
    </QueryClientProvider>
  );
  const open = () => act(async () => void (app = create(tree())));
  const saved = () => account.saved.shop;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    account.userId = 'ana';
    account.alerts = [];
    account.saved = { town: null, favoriteChainIds: [], shop: full } satisfies IUserSettings;
    account.get = vi.fn(async () => structuredClone(account.saved));
    account.patch = vi.fn(async (input: object) => {
      account.saved = { ...account.saved, ...structuredClone(input) };
      return structuredClone(account.saved);
    });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  afterEach(async () => {
    await act(async () => app.unmount());
    client.clear();
  });

  it('a pick before the settings load keeps the other prefs', async () => {
    let answer = () => undefined as void;
    account.get = vi.fn(() => new Promise((resolve) => (answer = () => resolve(structuredClone(account.saved)))));
    await open();
    await act(async () => shopping.savePrefs({ place: { town: 'Охрид' } }));
    expect(shopping.current.place).toEqual({ town: 'Охрид' });
    expect(account.patch).not.toHaveBeenCalled();
    account.get = vi.fn(async () => structuredClone(account.saved));
    answer();
    await tick();
    await tick();
    expect(saved()).toEqual({ ...full, place: { town: 'Охрид' } });
    expect(shopping.current).toEqual({ ...full, place: { town: 'Охрид' } });
  });

  it('a pick after the settings failed to load reads them first', async () => {
    account.get = vi.fn().mockRejectedValueOnce(new Error('503')).mockImplementation(async () => account.saved);
    await open();
    await tick();
    expect(shopping.settings.error).toBe(true);
    await act(async () => shopping.savePrefs({ maxKm: 10 }));
    await tick();
    expect(saved()).toEqual({ ...full, maxKm: 10 });
  });

  it('saves nothing while the settings still cannot be read', async () => {
    account.get = vi.fn().mockRejectedValue(new Error('503'));
    await open();
    await tick();
    await act(async () => shopping.savePrefs({ maxKm: 10 }));
    await tick();
    expect(account.patch).not.toHaveBeenCalled();
    expect(shopping.current.maxKm).toBeUndefined();
    expect(account.alerts).toEqual(['Me.settingsError']);
  });

  it('a failed change goes back and is not saved by the next one', async () => {
    await open();
    await tick();
    const works = account.patch;
    account.patch = vi.fn().mockRejectedValue(new Error('offline'));
    await act(async () => shopping.savePrefs({ place: { town: 'Охрид' } }));
    await tick();
    expect(shopping.current).toEqual(full);
    account.patch = works;
    await act(async () => shopping.savePrefs({ maxKm: 5 }));
    await tick();
    expect(saved()).toEqual({ ...full, maxKm: 5 });
  });

  it('a town picked on Home meanwhile is used, and the next change keeps it', async () => {
    await open();
    await tick();
    await act(async () => shopping.savePrefs({ maxKm: 5 }));
    await tick();
    // the second one is made before the first is answered
    await act(async () => {
      home.update(shopPlacePatch({ town: 'Охрид' }));
      shopping.savePrefs({ maxKm: 10 });
    });
    await tick(20);
    expect(shopping.current.place).toEqual({ town: 'Охрид' });
    expect(saved()).toEqual({ ...full, place: { town: 'Охрид' }, maxKm: 10 });
  });

  it('undefined clears a pref', async () => {
    await open();
    await tick();
    await act(async () => shopping.savePrefs({ maxKm: undefined }));
    await tick();
    expect(shopping.current.maxKm).toBeUndefined();
    expect(saved()).toEqual({ place: full.place, excludedChainIds: ['x'], maxKm: undefined });
  });

  it.each(['open', 'closed'])('a switch while the settings are read sends nothing to the next account (screen %s)', async (screen) => {
    const answers: (() => void)[] = [];
    account.get = vi.fn(() => new Promise((resolve) => void answers.push(() => resolve(structuredClone(account.saved)))));
    await open();
    await act(async () => shopping.savePrefs({ maxKm: 5 }));
    expect(answers).toHaveLength(2);
    account.session += 1;
    account.userId = 'bo';
    client.clear();
    await act(async () => (screen === 'closed' ? app.unmount() : app.update(tree())));
    answers.forEach((answer) => answer());
    await tick();
    expect(account.patch).not.toHaveBeenCalled();
    expect(account.alerts).toEqual([]);
  });

  it("one account's change never shows on, or saves to, the next", async () => {
    await open();
    await tick();
    let answer = () => undefined as void;
    account.patch = vi.fn(() => new Promise((resolve) => (answer = () => resolve({ ...account.saved, shop: { maxKm: 5 } }))));
    await act(async () => shopping.savePrefs({ maxKm: 5 }));
    account.userId = 'bo';
    account.session += 1;
    account.get = vi.fn(async () => ({ town: null, favoriteChainIds: [], shop: { maxKm: 1 } }));
    await act(async () => app.update(tree()));
    await tick();
    expect(shopping.current).toEqual({ maxKm: 1 });
    answer();
    await tick();
    expect(shopping.current).toEqual({ maxKm: 1 });
  });
});
