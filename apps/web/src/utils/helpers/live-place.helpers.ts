import type { TShopPlace } from '@smetka/shared-types';

import { roundCoordinate } from '@/components/layouts/shop-plan-panel/shop-plan-panel.helpers';

export interface IPoint {
  lat: number;
  lng: number;
}

/** a guess wider than this (a computer placed by its internet provider, often
 *  in another town) isn't where the shopper is */
const MAX_ACCURACY_M = 5000;
/** a trip never finished or cancelled stops holding its place */
const TRIP_PLACE_MS = 6 * 60 * 60 * 1000;

/** "Near me" was picked, or nothing was: the place is wherever the browser is
 *  now. A town, or a pin put on the map, stays put (the app's isPhonePlace). */
export const isLivePlace = (saved: TShopPlace | undefined): boolean => !saved || ('lat' in saved && saved.label === 'gps');

/** the browser's answer as a place (rounded to ~100 m); undefined when it's too rough */
export const pointOf = (coords: Pick<GeolocationCoordinates, 'latitude' | 'longitude' | 'accuracy'>): IPoint | undefined =>
  coords.accuracy > MAX_ACCURACY_M
    ? undefined
    : { lat: roundCoordinate(coords.latitude), lng: roundCoordinate(coords.longitude) };

/** the place a trip was started from, as stored; undefined when unreadable or too old */
export const heldPoint = (raw: string | undefined, now: number): IPoint | undefined => {
  try {
    const held = JSON.parse(raw ?? 'null') as (IPoint & { at: number }) | null;
    if (!held || !Number.isFinite(held.lat) || !Number.isFinite(held.lng) || !(now - held.at < TRIP_PLACE_MS)) return undefined;
    return { lat: held.lat, lng: held.lng };
  } catch {
    return undefined;
  }
};
