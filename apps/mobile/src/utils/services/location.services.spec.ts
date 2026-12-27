import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LocationServices } from './location.services';

const phone = vi.hoisted(() => ({ get: vi.fn(), request: vi.fn() }));
vi.mock('expo-location', () => ({
  PermissionStatus: { UNDETERMINED: 'undetermined', GRANTED: 'granted', DENIED: 'denied' },
  getForegroundPermissionsAsync: phone.get,
  requestForegroundPermissionsAsync: phone.request,
}));

describe('LocationServices.askOnce', () => {
  beforeEach(() => {
    phone.get.mockReset();
    phone.request.mockReset().mockResolvedValue({ status: 'granted' });
  });

  it('asks when the phone was never asked, one question for screens that need it together', async () => {
    phone.get.mockResolvedValue({ status: 'undetermined' });
    await Promise.all([LocationServices.askOnce(), LocationServices.askOnce()]);
    expect(phone.request).toHaveBeenCalledTimes(1);
  });

  it('never asks again after a yes or a no', async () => {
    for (const status of ['granted', 'denied']) {
      phone.get.mockResolvedValue({ status });
      await LocationServices.askOnce();
    }
    expect(phone.request).not.toHaveBeenCalled();
  });

  it('a phone that fails to answer does not stop the screen', async () => {
    phone.get.mockRejectedValue(new Error('no'));
    await expect(LocationServices.askOnce()).resolves.toBeUndefined();
  });
});
