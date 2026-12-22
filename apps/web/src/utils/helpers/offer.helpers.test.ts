import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ILandingOffer } from '@smetka/shared-types';

import { cheapestOffer } from './offer.helpers';

const offer = (slug: string, price: number, extra: Partial<ILandingOffer> = {}): ILandingOffer => ({
  chain: { id: slug, slug, name: slug },
  price,
  ...extra,
});

test('second-class and unconfirmed prices are never the cheapest', () => {
  const regular = offer('spar', 60);
  const offers = [
    offer('dim', 35, { secondClass: true }),
    offer('vero', 40, { unconfirmed: { stores: 1, stores30d: 14 } }),
    regular,
  ];
  assert.equal(cheapestOffer(offers), regular);
});

// the pear of 2026-12-22: only second-class offers, and the page said "Cheapest at Dim"
test('a product with only asides has no cheapest', () => {
  assert.equal(cheapestOffer([offer('dim', 67, { secondClass: true }), offer('spar', 89, { secondClass: true })]), undefined);
  assert.equal(cheapestOffer([]), undefined);
});
