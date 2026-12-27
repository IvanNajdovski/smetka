import type { Point } from '@/components/maps/route.helpers';
import { isInMacedonia, roundCoordinate } from '@/utils/services/location.helpers';

/** the zoom that fits 10 km around the pin on a phone; further out a pin would
 *  be a guess at the part of town */
export const PIN_MIN_ZOOM = 10;

/** the country's corners: what the map shows when no place is known */
export const COUNTRY: Point[] = [
  { lat: 40.85, lng: 20.45 },
  { lat: 42.37, lng: 23.03 },
];

/** the point to save, or nothing while the map is too far out or abroad */
export const pinFrom = (centre: Point, zoom: number): Point | undefined =>
  zoom >= PIN_MIN_ZOOM && isInMacedonia(centre.lat, centre.lng)
    ? { lat: roundCoordinate(centre.lat), lng: roundCoordinate(centre.lng) }
    : undefined;
