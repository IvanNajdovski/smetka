import assert from 'node:assert/strict';
import test from 'node:test';

import { heldPoint, isLivePlace, pointOf } from './live-place.helpers';

test('only "near me" (or nothing saved) follows the browser; a pin and a town stay put', () => {
  assert.equal(isLivePlace(undefined), true);
  assert.equal(isLivePlace({ lat: 42, lng: 21.4, label: 'gps' }), true);
  assert.equal(isLivePlace({ lat: 42, lng: 21.4 }), false);
  assert.equal(isLivePlace({ town: 'Битола' }), false);
});

test("a provider's guess at the town isn't a position", () => {
  assert.deepEqual(pointOf({ latitude: 41.03142, longitude: 21.33474, accuracy: 40 }), { lat: 41.031, lng: 21.335 });
  assert.equal(pointOf({ latitude: 41.9965, longitude: 21.4314, accuracy: 25_000 }), undefined);
});

test('a trip keeps its start for six hours', () => {
  const at = 1_000_000;
  const raw = JSON.stringify({ lat: 41.031, lng: 21.335, at });
  assert.deepEqual(heldPoint(raw, at + 60_000), { lat: 41.031, lng: 21.335 });
  assert.equal(heldPoint(raw, at + 7 * 3_600_000), undefined);
  assert.equal(heldPoint('nope', at), undefined);
  assert.equal(heldPoint(undefined, at), undefined);
});
