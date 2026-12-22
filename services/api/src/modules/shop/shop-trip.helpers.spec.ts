import { describe, expect, it } from 'vitest';

import { straightTripKm } from './shop-trip.helpers.js';

// ~1 km of latitude
const KM = 1 / 111.2;
const home = { lat: 42, lng: 21.4 };
const north = (km: number) => ({ lat: 42 + km * KM, lng: 21.4 });

describe('straightTripKm', () => {
  it('adds the leg between stores (two stores 1.5 km out in opposite directions: 4.5 km)', () => {
    expect(straightTripKm(home, [north(1.5), north(-1.5)])).toBeCloseTo(4.5, 1);
  });

  it('takes the shortest order, whatever order the stops come in', () => {
    // far first would be 3 + 2 = 5; near first is 1 + 2 = 3
    expect(straightTripKm(home, [north(3), north(1)])).toBeCloseTo(3, 1);
  });

  it('one store is the straight line to it', () => {
    expect(straightTripKm(home, [north(2)])).toBeCloseTo(2, 1);
  });
});
