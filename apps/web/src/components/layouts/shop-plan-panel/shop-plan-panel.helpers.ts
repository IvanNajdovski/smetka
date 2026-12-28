// the location leaves the device rounded to ~100 m: enough to find the
// nearest stores, not the user's door
export const roundCoordinate = (value: number): number => Math.round(value * 1000) / 1000;

/** a smaller move keeps the saved place, so the plan isn't asked for again */
const MOVED_KM = 0.3;

/** "near me" was saved somewhere else: far enough from here to plan anew.
 *  A degree in North Macedonia: 111 km north, 83 km east */
export const hasMoved = (saved: { lat: number; lng: number }, now: { lat: number; lng: number }): boolean =>
  Math.hypot((saved.lat - now.lat) * 111, (saved.lng - now.lng) * 83) > MOVED_KM;
