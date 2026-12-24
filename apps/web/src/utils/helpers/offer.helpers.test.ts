import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ILandingOffer } from '@smetka/shared-types';

import { cheapestOffer, offerKey } from './offer.helpers';

const offer = (slug: string, price: number, extra: Partial<ILandingOffer> = {}): ILandingOffer => ({
  chain: { id: slug, slug, name: slug },
  price,
  ...extra,
});

test('second-class, short-dated, reduced and unconfirmed prices are never the cheapest', () => {
  const regular = offer('spar', 60);
  const offers = [
    offer('dim', 35, { secondClass: true }),
    offer('zegin', 30, { shortDated: { until: '2027-03' } }),
    offer('kam', 45, { shortDated: {} }),
    offer('zito', 20, { reduced: true }),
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

test("a chain's regular, second-class, short-dated and reduced rows have their own keys", () => {
  const rows = [offer('vero', 60), offer('vero', 40, { secondClass: true }), offer('vero', 30, { shortDated: {} }), offer('vero', 25, { reduced: true }), offer('vero', 20, { secondClass: true, shortDated: {} })];
  assert.equal(new Set(rows.map(offerKey)).size, 5);
});
