import { describe, expect, it } from 'vitest';

import { isPinPlace, savedShopPlace, shopPlacePatch } from './shop-place.helpers';

const gps = { lat: 42, lng: 21.4, label: 'gps' };

describe('shop place', () => {
  it('a town picked on Home is the place, and the older town too', () => {
    expect(shopPlacePatch({ town: 'Битола' })).toEqual({ town: 'Битола', shop: { place: { town: 'Битола' } } });
  });

  it('a location, or clearing it, takes the older town away', () => {
    expect(shopPlacePatch(gps)).toEqual({ town: null, shop: { place: gps } });
    expect(shopPlacePatch(undefined)).toEqual({ town: null, shop: { place: undefined } });
  });

  it('a town saved before places existed still counts', () => {
    expect(savedShopPlace({}, 'Охрид')).toEqual({ town: 'Охрид' });
  });

  it('only a point put on the map by hand is a pin', () => {
    expect(isPinPlace({ lat: 42, lng: 21.4 })).toBe(true);
    expect(isPinPlace(gps)).toBe(false);
    expect(isPinPlace({ town: 'Битола' })).toBe(false);
    expect(isPinPlace(undefined)).toBe(false);
  });
});
