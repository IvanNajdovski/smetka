// Straight-line trips, the fallback when our OSRM doesn't answer
// (docs/shopping-flow.md, section 2). Pure; shop-trip.helpers.spec.ts.

import { distanceKm } from './shop-plan.helpers.js';
import type { IRoutePoint } from './shop-route.helpers.js';

/**
 * The shortest straight-line trip from `start` through every stop, trying
 * every order (at most 3 stops: 6 orders), like OSRM's trip service, which
 * also fixes the start and picks the quickest order.
 */
export function straightTripKm(start: IRoutePoint, stops: IRoutePoint[]): number {
  const leg = (a: IRoutePoint, b: IRoutePoint) => distanceKm(a.lat, a.lng, b.lat, b.lng);
  let best = Infinity;
  const walk = (at: IRoutePoint, left: IRoutePoint[], sum: number) => {
    if (sum >= best) return;
    if (left.length === 0) {
      best = sum;
      return;
    }
    left.forEach((next, i) => walk(next, [...left.slice(0, i), ...left.slice(i + 1)], sum + leg(at, next)));
  };
  walk(start, stops, 0);
  return best;
}
