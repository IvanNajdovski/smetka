import type { TShopPlace } from '@smetka/shared-types';

import { SHOP_TRIP_PLACE_STORAGE_KEY } from '@/utils/constants/storage.constants';

import { LocationResultEnum, LocationServices, type TLocationResult } from './location.services';
import { StorageServices } from './storage.services';

interface IPoint {
  lat: number;
  lng: number;
}

/** a smaller move keeps the place, so the stores and the plan aren't asked again */
const MOVED_KM = 0.3;
/** a trip never finished or cancelled stops holding its place */
const TRIP_PLACE_MS = 6 * 60 * 60 * 1000;

const kmBetween = (a: IPoint, b: IPoint) => Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 83);

// the last position read while the app runs, shared by Home, Search and Shopping
let last: IPoint | undefined;

/** "Use my location" was picked, or nothing was: the place is wherever the
 *  phone is now. A town, or a pin put on the map, stays put. */
export const isPhonePlace = (saved: TShopPlace | undefined): boolean =>
  !saved || ('lat' in saved && saved.label === 'gps');

export class LivePlaceServices {
  /** where the phone is now, asking to allow it only the very first time; with no position,
   *  the last one read since the app opened. Never the coordinates saved with
   *  "my location": they may be days old and from another part of town, so
   *  with nothing read the screens ask for the place instead. */
  static async read(): Promise<IPoint | undefined> {
    await LocationServices.askOnce();
    const position = await LocationServices.getPositionIfAllowed();
    if (position.status === LocationResultEnum.Denied) return undefined;
    if (position.status !== LocationResultEnum.Ok) return last;
    const now = { lat: position.lat, lng: position.lng };
    if (!last || kmBetween(last, now) > MOVED_KM) last = now;
    return last;
  }

  /** "Use my location" was tapped: asks for permission, and the answer counts
   *  as the last position read. A trip under way moves here too, wherever it
   *  was tapped (Home, "Your location", Shopping) */
  static async locate(): Promise<TLocationResult> {
    const position = await LocationServices.getCurrentPosition();
    if (position.status === LocationResultEnum.Ok) {
      last = { lat: position.lat, lng: position.lng };
      await LivePlaceServices.endTrip();
    }
    return position;
  }

  /** a trip starts here: its stores mustn't change on the way to them */
  static async holdForTrip(place: IPoint): Promise<void> {
    await StorageServices.set(SHOP_TRIP_PLACE_STORAGE_KEY, { lat: place.lat, lng: place.lng, at: Date.now() });
  }

  static async heldForTrip(): Promise<IPoint | undefined> {
    const held = await StorageServices.get<IPoint & { at: number }>(SHOP_TRIP_PLACE_STORAGE_KEY);
    if (!held || !(Date.now() - held.at < TRIP_PLACE_MS)) return undefined;
    return { lat: held.lat, lng: held.lng };
  }

  static async endTrip(): Promise<void> {
    await StorageServices.delete(SHOP_TRIP_PLACE_STORAGE_KEY);
  }
}
