import { describe, expect, it } from 'vitest';

import { osrmCoordinates, toShopRoute, tripPoints } from './shop-route.helpers.js';

const a = { lat: 42.0, lng: 21.4 };
const b = { lat: 41.98, lng: 21.45 };
const c = { lat: 42.01, lng: 21.46 };

describe('tripPoints', () => {
  it('puts the start first', () => {
    expect(tripPoints([b, c], a)).toEqual({ points: [a, b, c], stopAt: [1, 2] });
  });

  it('without a start, moves the rotated stop to the front', () => {
    expect(tripPoints([a, b, c], undefined, 2)).toEqual({ points: [c, a, b], stopAt: [1, 2, 0] });
  });
});

describe('osrmCoordinates', () => {
  it('writes lng,lat pairs', () => {
    expect(osrmCoordinates([a, b])).toBe('21.400000,42.000000;21.450000,41.980000');
  });
});

describe('toShopRoute', () => {
  const trip = (indexes: number[]) => ({
    code: 'Ok',
    trips: [{ distance: 11214, duration: 1206, geometry: { coordinates: [[21.4, 42.0], [21.46, 42.01]] as [number, number][] } }],
    waypoints: indexes.map((waypoint_index) => ({ waypoint_index })),
  });

  it('orders the stops by where the trip visits them', () => {
    // start, then stop 1 visited third, stop 0 second
    expect(toShopRoute(trip([0, 2, 1]), [1, 2])).toMatchObject({ order: [1, 0], distanceKm: 11.2, durationMin: 20 });
  });

  it('gives nothing when OSRM found no trip', () => {
    expect(toShopRoute({ code: 'NoTrips' }, [1])).toBeUndefined();
  });
});
