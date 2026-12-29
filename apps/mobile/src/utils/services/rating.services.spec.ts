import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RatingServices } from './rating.services';

const { store, review } = vi.hoisted(() => ({
  store: { data: new Map<string, unknown>(), canWrite: true },
  review: { isAvailableAsync: vi.fn(), requestReview: vi.fn() },
}));
vi.mock('expo-store-review', () => review);
vi.mock('./storage.services', () => ({
  StorageServices: {
    get: async (key: string) => store.data.get(key),
    set: async (key: string, value: unknown) => {
      if (store.canWrite) store.data.set(key, value);
      return store.canWrite;
    },
  },
}));

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

describe('RatingServices.tripFinished', () => {
  beforeEach(() => {
    store.data.clear();
    store.canWrite = true;
    review.isAvailableAsync.mockReset().mockResolvedValue(true);
    review.requestReview.mockReset().mockResolvedValue(undefined);
  });

  it('asks after the second trip, not the first', async () => {
    await RatingServices.tripFinished(NOW);
    expect(review.requestReview).not.toHaveBeenCalled();
    await RatingServices.tripFinished(NOW + DAY);
    expect(review.requestReview).toHaveBeenCalledTimes(1);
  });

  it('asks again only 90 days later', async () => {
    await RatingServices.tripFinished(NOW);
    await RatingServices.tripFinished(NOW);
    await RatingServices.tripFinished(NOW + 89 * DAY);
    expect(review.requestReview).toHaveBeenCalledTimes(1);
    await RatingServices.tripFinished(NOW + 90 * DAY);
    expect(review.requestReview).toHaveBeenCalledTimes(2);
  });

  it('never asks when it cannot remember that it did', async () => {
    store.data.set('smetka.rating', { trips: 5 });
    store.canWrite = false;
    await RatingServices.tripFinished(NOW);
    expect(review.requestReview).not.toHaveBeenCalled();
  });

  it('stays quiet when the store is missing or fails', async () => {
    store.data.set('smetka.rating', { trips: 5 });
    review.isAvailableAsync.mockResolvedValue(false);
    await RatingServices.tripFinished(NOW);
    expect(review.requestReview).not.toHaveBeenCalled();
    store.data.set('smetka.rating', { trips: 5 });
    review.isAvailableAsync.mockResolvedValue(true);
    review.requestReview.mockRejectedValue(new Error('no store'));
    await expect(RatingServices.tripFinished(NOW)).resolves.toBeUndefined();
  });
});
