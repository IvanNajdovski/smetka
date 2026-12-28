import assert from 'node:assert/strict';
import test from 'node:test';

import { hasMoved } from './shop-plan-panel.helpers';

test('near me follows a move across town, not a few steps', () => {
  const karpos = { lat: 42.005, lng: 21.39 };
  assert.equal(hasMoved(karpos, { lat: 42.006, lng: 21.391 }), false);
  assert.equal(hasMoved(karpos, { lat: 41.96, lng: 21.45 }), true);
});
