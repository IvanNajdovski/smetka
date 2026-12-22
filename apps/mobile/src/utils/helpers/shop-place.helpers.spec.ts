import type { IShopPrefs } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';

import { savedShopPlace, shopPlacePatch, withoutQuietPlace } from './shop-place.helpers';

const gps = { lat: 42, lng: 21.4, label: 'gps' };
const shop: IShopPrefs = { place: gps, maxKm: 3, excludedChainIds: ['a'] };

describe('shop place', () => {
  it('a town picked on Home replaces the saved shopping location', () => {
    const saved = shopPlacePatch(shop, { town: 'Битола' });
    expect(saved).toEqual({ town: 'Битола', shop: { place: { town: 'Битола' }, maxKm: 3, excludedChainIds: ['a'] } });
    expect(savedShopPlace(saved.shop, saved.town ?? undefined)).toEqual({ town: 'Битола' });
  });

  it('a location replaces the saved town', () => {
    expect(shopPlacePatch({ place: { town: 'Битола' } }, gps)).toEqual({ town: null, shop: { place: gps } });
  });

  it('clearing leaves no place behind and keeps the other prefs', () => {
    const saved = shopPlacePatch(shop, undefined);
    expect(saved).toEqual({ town: null, shop: { maxKm: 3, excludedChainIds: ['a'] } });
    expect(savedShopPlace(saved.shop, saved.town ?? undefined)).toBeUndefined();
  });

  it('a town saved before places existed still counts', () => {
    expect(savedShopPlace({}, 'Охрид')).toEqual({ town: 'Охрид' });
  });

  it('saves a picked place, never one only read quietly', () => {
    const quiet = { lat: 42, lng: 21.4 };
    expect(withoutQuietPlace({ place: quiet, maxKm: 5 }, quiet)).toEqual({ maxKm: 5 });
    expect(withoutQuietPlace({ place: gps, maxKm: 5 }, quiet)).toEqual({ place: gps, maxKm: 5 });
  });
});
