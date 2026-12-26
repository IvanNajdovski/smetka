import { useEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MapLink } from './map-link';

// The real row and its place lookup; the map, the requests and the phone's
// position are replaced

const api = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  isUserFailed: false,
  getPosition: vi.fn(),
}));

const resume = vi.hoisted(() => ({ app: undefined as undefined | ((state: string) => void) }));
vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, listener: (state: string) => void) => {
      resume.app = listener;
      return { remove: () => undefined };
    },
  },
}));
vi.mock('@/utils/services/storage.services', () => ({ StorageServices: {} }));
vi.mock('expo-router', () => ({ useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) }));
vi.mock('use-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@/api/queries/landing/landing.queries', () => ({ useChainDirectoryQuery: () => ({}) }));
vi.mock('@/api/queries/user-settings/user-settings.queries', () => ({ useUserSettings: () => api.settings }));
vi.mock('@/context/auth/useAuth.hook', () => ({ useAuth: () => ({ isUserFailed: api.isUserFailed }) }));
vi.mock('@/utils/helpers/shop-place.helpers', () => ({
  savedShopPlace: (shop?: { place?: unknown }, town?: string) => shop?.place ?? (town ? { town } : undefined),
}));
vi.mock('@/utils/services/location.services', () => ({
  LocationResultEnum: { Ok: 'ok', Denied: 'denied' },
  LocationServices: { getPositionIfAllowed: api.getPosition },
}));
vi.mock('@/components/buttons/browse-link-button/browse-link-button.component', () => ({ BrowseLinkButton: 'Row' }));
vi.mock('./nearby-map', () => ({ NearbyMap: 'NearbyMap' }));

describe('MapLink', () => {
  let tree: ReactTestRenderer;
  const show = () => act(async () => void (tree = create(<MapLink />)));
  const row = () => tree.root.findByType('Row' as never).props;
  const map = () => tree.root.findByType('NearbyMap' as never).props;
  const tap = () => act(async () => row().onPress());

  beforeEach(() => {
    api.settings = { busy: false };
    api.isUserFailed = false;
    api.getPosition.mockReset();
  });

  it('does not read the position until the map is opened', async () => {
    api.getPosition.mockResolvedValue({ status: 'ok', lat: 42, lng: 21 });
    await show();
    expect(api.getPosition).not.toHaveBeenCalled();
    await tap();
    expect(api.getPosition).toHaveBeenCalledTimes(1);
    expect(map().map).toEqual({});
    expect(map().nearby.start).toEqual({ lat: 42, lng: 21 });
  });

  it('waits for the position with a spinner, then opens', async () => {
    let answer: (result: unknown) => void = () => undefined;
    api.getPosition.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await show();
    await tap();
    expect(row().isLoading).toBe(true);
    expect(map().map).toBeUndefined();
    // location not allowed: it still opens, on the place picker
    await act(async () => answer({ status: 'denied' }));
    expect(row().isLoading).toBe(false);
    expect(map().map).toEqual({});
  });

  it('opens at once on the saved place, without the position', async () => {
    api.settings = { busy: false, town: 'Битола' };
    await show();
    await tap();
    expect(map().map).toEqual({});
    expect(map().nearby.place).toEqual({ town: 'Битола' });
    expect(api.getPosition).not.toHaveBeenCalled();
  });

  it('"my location" saved elsewhere: shows where the phone is now, and again when the app comes back', async () => {
    api.settings = { busy: false, shop: { place: { lat: 42.005, lng: 21.39, label: 'gps' } } };
    api.getPosition.mockResolvedValue({ status: 'ok', lat: 41.14, lng: 22.5 });
    await show();
    await tap();
    expect(map().nearby.start).toEqual({ lat: 41.14, lng: 22.5 });
    api.getPosition.mockResolvedValue({ status: 'ok', lat: 41.03, lng: 21.33 });
    await act(async () => resume.app?.('active'));
    expect(map().nearby.start).toEqual({ lat: 41.03, lng: 21.33 });
  });

  it('location switched off since: asks for the place, never the old position', async () => {
    api.settings = { busy: false, shop: { place: { lat: 42.005, lng: 21.39, label: 'gps' } } };
    api.getPosition.mockResolvedValue({ status: 'denied' });
    await show();
    await tap();
    expect(map().map).toEqual({});
    expect(map().nearby.place).toBeUndefined();
  });

  it('a pin put on the map by hand stays put', async () => {
    api.settings = { busy: false, shop: { place: { lat: 42.005, lng: 21.39, label: 'Карпош' } } };
    await show();
    await tap();
    expect(map().nearby.start).toEqual({ lat: 42.005, lng: 21.39 });
    expect(api.getPosition).not.toHaveBeenCalled();
  });

  // the settings never come then: they stay busy until the account is back
  it("opens when the account didn't load, without its saved place", async () => {
    api.settings = { busy: true };
    api.isUserFailed = true;
    api.getPosition.mockResolvedValue({ status: 'ok', lat: 42, lng: 21 });
    await show();
    await tap();
    expect(row().isLoading).toBe(false);
    expect(map().map).toEqual({});
    expect(map().nearby.start).toEqual({ lat: 42, lng: 21 });
  });

  it('opened again, waits for the new position instead of showing the last one', async () => {
    api.getPosition.mockResolvedValueOnce({ status: 'ok', lat: 42, lng: 21 });
    await show();
    await tap();
    await act(async () => map().onClose());
    let answer: (result: unknown) => void = () => undefined;
    api.getPosition.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await tap();
    expect(row().isLoading).toBe(true);
    expect(map().map).toBeUndefined();
    await act(async () => answer({ status: 'ok', lat: 41, lng: 22 }));
    expect(map().map).toEqual({});
    expect(map().nearby.start).toEqual({ lat: 41, lng: 22 });
  });

  it('stays open while a place picked on it is being saved', async () => {
    api.getPosition.mockResolvedValue({ status: 'denied' });
    await show();
    await tap();
    api.settings = { busy: true };
    await act(async () => map().nearby.setPlace({ town: 'Битола' }));
    expect(map().map).toEqual({});
    api.settings = { busy: false, town: 'Битола' };
    await act(async () => tree.update(<MapLink />));
    expect(map().map).toEqual({});
    expect(map().nearby.place).toEqual({ town: 'Битола' });
  });
});
