import * as StoreReview from 'expo-store-review';

import { RATING_STORAGE_KEY } from '@/utils/constants/storage.constants';

import { StorageServices } from './storage.services';

interface IRatingState {
  /** finished trips where something was bought */
  trips: number;
  /** when the card was last asked for */
  askedAt?: number;
}

const MIN_TRIPS = 2;
const ASK_AGAIN_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * The store's own rating card (Google Play, App Store), asked for once a trip
 * is finished. The store decides whether it shows and never tells us, so
 * nothing on screen may depend on it. Never call it from a button.
 */
export class RatingServices {
  static async tripFinished(now = Date.now()): Promise<void> {
    const saved = await StorageServices.get<IRatingState>(RATING_STORAGE_KEY);
    const state: IRatingState = { ...saved, trips: (saved?.trips ?? 0) + 1 };
    const isDue = state.trips >= MIN_TRIPS && (!state.askedAt || now - state.askedAt >= ASK_AGAIN_MS);
    // remembered before asking; a store that can't keep it would ask after every trip
    const isKept = await StorageServices.set(RATING_STORAGE_KEY, isDue ? { ...state, askedAt: now } : state);
    if (!isDue || !isKept) return;
    try {
      if (await StoreReview.isAvailableAsync()) await StoreReview.requestReview();
    } catch {
      // a phone without the store: nothing to show
    }
  }
}
