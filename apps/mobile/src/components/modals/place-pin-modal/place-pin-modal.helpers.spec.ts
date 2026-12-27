import { describe, expect, it } from 'vitest';

import { viewport } from '@/components/maps/route.helpers';

import { COUNTRY, PIN_MIN_ZOOM, pinFrom } from './place-pin-modal.helpers';

describe('pinFrom', () => {
  it('rounds the middle of the map to ~100 m', () => {
    expect(pinFrom({ lat: 41.99654, lng: 21.43142 }, 15)).toEqual({ lat: 41.997, lng: 21.431 });
  });
  it('gives nothing on the whole country, or abroad', () => {
    expect(viewport(COUNTRY, 360, 480).z).toBeLessThan(PIN_MIN_ZOOM);
    expect(pinFrom({ lat: 41.6, lng: 21.7 }, PIN_MIN_ZOOM - 1)).toBeUndefined();
    expect(pinFrom({ lat: 44.8, lng: 20.46 }, 15)).toBeUndefined();
  });
});
