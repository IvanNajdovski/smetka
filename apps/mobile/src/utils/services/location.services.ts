import * as Location from 'expo-location';

import { isInMacedonia, roundCoordinate } from './location.helpers';

export enum LocationResultEnum {
  Ok = 'ok',
  Denied = 'denied',
  Failed = 'failed',
}

export type TLocationResult =
  | { status: LocationResultEnum.Ok; lat: number; lng: number }
  | { status: LocationResultEnum.Denied | LocationResultEnum.Failed };

/** a fix can take long indoors (or never come); then the town picker takes over */
const POSITION_TIMEOUT_MS = 15_000;
/** without the user waiting for it, a shorter try */
const QUIET_TIMEOUT_MS = 10_000;
/** a last known position this recent is taken as where the phone is now */
const LAST_KNOWN_MAX_AGE_MS = 60 * 1000;
/** an older one only when no fresh fix comes */
const LAST_KNOWN_FALLBACK_AGE_MS = 30 * 60 * 1000;
/** and when the user asked where they are now, hardly older: else it says it couldn't find them */
const ASKED_FALLBACK_AGE_MS = 5 * 60 * 1000;

const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
  Promise.race([promise, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

// a fresh fix within the timeout, else the last one known. Balanced answers
// from Wi-Fi and cells, and never does on a phone where only GPS is on, so
// High is asked beside it: the first answer counts. Android's "improve
// accuracy" dialog opens only when the user asked for the position.
const freshPosition = async (timeoutMs: number, mayAsk: boolean) => {
  const ask = (accuracy: Location.LocationAccuracy, mayShowUserSettingsDialog: boolean) =>
    Location.getCurrentPositionAsync({ accuracy, mayShowUserSettingsDialog });
  try {
    return await withTimeout(
      Promise.any([ask(Location.Accuracy.Balanced, mayAsk), ask(Location.Accuracy.High, false)]),
      timeoutMs,
    );
  } catch (error) {
    const known = await Location.getLastKnownPositionAsync({
      maxAge: mayAsk ? ASKED_FALLBACK_AGE_MS : LAST_KNOWN_FALLBACK_AGE_MS,
    });
    if (known) return known;
    throw error;
  }
};

const readPosition = async (timeoutMs: number, mayAsk: boolean): Promise<TLocationResult> => {
  const position =
    (await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS })) ??
    (await freshPosition(timeoutMs, mayAsk));
  const { latitude, longitude } = position.coords;
  if (!isInMacedonia(latitude, longitude)) return { status: LocationResultEnum.Failed };
  return { status: LocationResultEnum.Ok, lat: roundCoordinate(latitude), lng: roundCoordinate(longitude) };
};

// The phone's position is the default place, so the phone asks to allow it the
// first time a screen needs it (`askOnce`), and again only when the user taps
// "Use my location"; a town or a pin is the fallback.
// Foreground only; a position outside the country counts as failed.
export class LocationServices {
  private static asking: Promise<void> | undefined;

  /** the phone's own "Allow location?", only if it was never answered: a no
   *  is not asked about again. Screens that need it together share one question */
  static askOnce(): Promise<void> {
    this.asking ??= (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status === Location.PermissionStatus.UNDETERMINED) await Location.requestForegroundPermissionsAsync();
      } catch {
        // no answer: the same as not allowed
      } finally {
        this.asking = undefined;
      }
    })();
    return this.asking;
  }

  static async getCurrentPosition(): Promise<TLocationResult> {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) return { status: LocationResultEnum.Denied };
      return await readPosition(POSITION_TIMEOUT_MS, true);
    } catch {
      return { status: LocationResultEnum.Failed };
    }
  }

  /** the position only if location was allowed before: never asks */
  static async getPositionIfAllowed(): Promise<TLocationResult> {
    try {
      const permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted) return { status: LocationResultEnum.Denied };
      return await readPosition(QUIET_TIMEOUT_MS, false);
    } catch {
      return { status: LocationResultEnum.Failed };
    }
  }
}
