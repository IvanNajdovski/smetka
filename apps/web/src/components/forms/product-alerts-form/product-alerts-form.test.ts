import assert from 'node:assert/strict';
import test from 'node:test';
import { availabilityMarkets } from './product-alerts-form.helpers';

const chains = [
  { id: 'a', name: 'A', towns: { Ohrid: 2, Bitola: 4 } },
  { id: 'b', name: 'B', towns: { Ohrid: 1, Bitola: 1 } },
  { id: 'c', name: 'C', towns: { Ohrid: 0, Bitola: 9 } },
  { id: 'd', name: 'D', towns: { Ohrid: 3, Bitola: 1 } },
];

test('local favorites come first without bringing in out-of-town chains', () => {
  const markets = availabilityMarkets(chains, 'Ohrid', ['b', 'c']);
  assert.deepEqual(markets.map(({ id, count }) => [id, count]), [['b', 1], ['d', 3], ['a', 2]]);
  assert.deepEqual(availabilityMarkets(chains, 'Other', ['a']), []);
});

test('all towns includes every chain and ranks favorites before national branch counts', () => {
  const markets = availabilityMarkets(chains, '', ['b', 'a']);
  assert.deepEqual(markets.map(({ id }) => id), ['a', 'b', 'c', 'd']);
});
