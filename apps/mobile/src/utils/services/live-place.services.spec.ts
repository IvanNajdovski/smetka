import { beforeEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ read: vi.fn(), ask: vi.fn(), stored: new Map<string, unknown>() }));
vi.mock('./location.services', () => ({
  LocationResultEnum: { Ok: 'ok', Denied: 'denied', Failed: 'failed' },
  LocationServices: { getPositionIfAllowed: phone.read, getCurrentPosition: phone.ask, askOnce: async () => undefined },
}));
vi.mock('./storage.services', () => ({
  StorageServices: {
    get: async (key: string) => phone.stored.get(key) ?? null,
    set: async (key: string, value: unknown) => void phone.stored.set(key, value),
    delete: async (key: string) => void phone.stored.delete(key),
  },
}));

const karpos = { lat: 42.005, lng: 21.39, label: 'gps' };
const ok = (lat: number, lng: number) => ({ status: 'ok', lat, lng });

describe('LivePlaceServices', () => {
  let service: typeof import('./live-place.services');
  beforeEach(async () => {
    vi.resetModules();
    vi.useRealTimers();
    phone.stored.clear();
    service = await import('./live-place.services');
  });

  it('only "my location" and no place at all follow the phone', () => {
    expect(service.isPhonePlace(undefined)).toBe(true);
    expect(service.isPhonePlace(karpos)).toBe(true);
    expect(service.isPhonePlace({ town: 'Битола' })).toBe(false);
    expect(service.isPhonePlace({ lat: 42, lng: 21, label: 'Карпош' })).toBe(false);
  });

  it('is where the phone is now, not where it was saved; a few steps change nothing', async () => {
    phone.read.mockResolvedValueOnce(ok(41.03, 21.33));
    expect(await service.LivePlaceServices.read()).toEqual({ lat: 41.03, lng: 21.33 });
    phone.read.mockResolvedValueOnce(ok(41.031, 21.331));
    expect(await service.LivePlaceServices.read()).toEqual({ lat: 41.03, lng: 21.33 });
    phone.read.mockResolvedValueOnce(ok(41.05, 21.33));
    expect(await service.LivePlaceServices.read()).toEqual({ lat: 41.05, lng: 21.33 });
  });

  it('without a position: the last one read, never the coordinates saved before', async () => {
    phone.read.mockResolvedValue({ status: 'failed' });
    expect(await service.LivePlaceServices.read()).toBeUndefined();
    phone.read.mockResolvedValueOnce(ok(41.03, 21.33));
    await service.LivePlaceServices.read();
    expect(await service.LivePlaceServices.read()).toEqual({ lat: 41.03, lng: 21.33 });
    phone.read.mockResolvedValue({ status: 'denied' });
    expect(await service.LivePlaceServices.read()).toBeUndefined();
  });

  it('"Use my location" counts as read, so a quiet try that fails right after keeps it', async () => {
    phone.ask.mockResolvedValueOnce(ok(41.03, 21.33));
    await service.LivePlaceServices.locate();
    phone.read.mockResolvedValue({ status: 'failed' });
    expect(await service.LivePlaceServices.read()).toEqual({ lat: 41.03, lng: 21.33 });
  });

  it('"Use my location" during a trip leaves the place it started from; a failed try keeps it', async () => {
    const { LivePlaceServices } = service;
    await LivePlaceServices.holdForTrip(karpos);
    phone.ask.mockResolvedValueOnce({ status: 'failed' });
    await LivePlaceServices.locate();
    expect(await LivePlaceServices.heldForTrip()).toEqual({ lat: 42.005, lng: 21.39 });
    phone.ask.mockResolvedValueOnce(ok(41.96, 21.45));
    await LivePlaceServices.locate();
    expect(await LivePlaceServices.heldForTrip()).toBeUndefined();
  });

  it('a trip keeps its place until it ends, or for six hours', async () => {
    const { LivePlaceServices } = service;
    await LivePlaceServices.holdForTrip(karpos);
    expect(await LivePlaceServices.heldForTrip()).toEqual({ lat: 42.005, lng: 21.39 });
    vi.useFakeTimers({ now: Date.now() + 7 * 60 * 60 * 1000 });
    expect(await LivePlaceServices.heldForTrip()).toBeUndefined();
    vi.useRealTimers();
    await LivePlaceServices.endTrip();
    expect(await LivePlaceServices.heldForTrip()).toBeUndefined();
  });
});
