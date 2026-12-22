import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseShopDraft } from '../../../hooks/use-shop-session/use-shop-session.helpers';
import { groupByStop } from './shop-trip-step.helpers';

const MILK = '0b9f6a3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const line = (id: string, addedAt: number, checked = false) => ({ id, name: id, qty: 1, checked, addedAt });
const stop = (storeId: string, productIds: string[]) => ({
  storeId,
  name: storeId,
  storeName: `${storeId} centre`,
  productIds,
  subtotal: 100,
});

test('products go to their stop in visiting order, what no stop has last, ticked ones sink', () => {
  const items = [line('milk', 1, true), line('bread', 2), line('soap', 3), line('eggs', 4)];
  const groups = groupByStop(items, {
    missingIds: ['eggs'],
    prices: {},
    total: 200,
    chains: [stop('vero', ['milk', 'bread']), stop('dm', ['soap'])],
  });
  assert.deepEqual(
    groups.map((g) => [g.key, g.items.map((i) => i.id)]),
    [
      ['vero', ['bread', 'milk']],
      ['dm', ['soap']],
      ['elsewhere', ['eggs']],
    ],
  );
});

test('a stop with none of the products is left out; no trip yet is one group', () => {
  const items = [line('milk', 1)];
  const trip = { missingIds: [], prices: {}, total: 50, chains: [stop('vero', ['milk']), stop('kam', [])] };
  assert.deepEqual(groupByStop(items, trip).map((g) => g.key), ['vero']);
  assert.deepEqual(groupByStop(items, undefined).map((g) => g.key), ['all']);
});

test('a stored draft is read back, and junk in it is dropped', () => {
  const draft = parseShopDraft(
    JSON.stringify({
      listIds: ['a', 'b'],
      excluded: ['x'],
      // product ids are uuids; anything else is dropped
      extras: [line(MILK, 1), line('not-a-uuid', 2)],
      qty: { milk: 3, bad: 0, worse: 'two' },
      budget: 1500,
    }),
  );
  assert.deepEqual(draft?.listIds, ['a', 'b']);
  assert.deepEqual(draft?.qty, { milk: 3 });
  assert.equal(draft?.extras.length, 1);
  assert.equal(draft?.budget, 1500);
  assert.equal(parseShopDraft(JSON.stringify({ listIds: 'a', budget: -5 }))?.budget, null);
  assert.equal(parseShopDraft('{not json'), undefined);
  assert.equal(parseShopDraft(undefined), undefined);
});
