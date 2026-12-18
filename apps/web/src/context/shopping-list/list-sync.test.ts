import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { followListMerges } from './list-merges';
import { mergeEdit } from './list-merge';
import { ListSync, type SaveState } from './list-sync';
import { estimatePrices } from '../../api/services/shop/list-prices';
import { getListProducts } from '../../api/services/shop/shop.service';

const milk = { id: 'milk', name: 'Milk', qty: 1, checked: false, addedAt: 1 };
const list = { id: 'weekly', name: 'Weekly', items: [milk], updatedAt: '2026-01-01T00:00:00.000Z' };
const edit = { id: list.id, before: list, after: { ...list, items: [{ ...milk, qty: 2 }] } };

test('quantity, tick, rename and additions from separate tabs merge', () => {
  const bread = { ...milk, id: 'bread' };
  const merged = mergeEdit({ name: 'Family', items: [{ ...milk, checked: true }, bread] }, edit);
  assert.equal(merged.conflict, false);
  assert.equal(merged.name, 'Family');
  assert.deepEqual(
    merged.items.map((i) => [i.id, i.qty, i.checked]),
    [
      ['milk', 2, true],
      ['bread', 1, false],
    ],
  );
});

test('different quantities and delete versus edit require a choice, identical retries do not', () => {
  assert.equal(mergeEdit({ ...list, items: [{ ...milk, qty: 3 }] }, edit).conflict, true);
  assert.equal(mergeEdit({ ...list, items: [] }, edit).conflict, true);
  assert.equal(mergeEdit(edit.after, edit).conflict, false);
  assert.equal(mergeEdit(edit.after, { ...edit, after: { ...list, items: [] } }).conflict, true);
});

test('a stale rename cannot resurrect removed items', () => {
  const merged = mergeEdit({ ...list, items: [] }, { ...edit, after: { ...list, name: 'Family' } });
  assert.deepEqual(merged, { name: 'Family', items: [], conflict: false });
});

test('a combined list over the limit is not silently truncated', () => {
  const items = Array.from({ length: 60 }, (_, i) => ({ ...milk, id: String(i) }));
  const merged = mergeEdit({ ...list, items }, { ...edit, before: { ...list, items: [] } });
  assert.equal(merged.conflict, true);
  assert.equal(merged.items.length, 61);
});

function browser() {
  const records: Record<string, string> = {};
  Object.defineProperties(records, {
    getItem: { value: (key: string) => records[key] ?? null },
    setItem: {
      value: (key: string, value: string) => {
        records[key] = value;
      },
    },
    removeItem: {
      value: (key: string) => {
        delete records[key];
      },
    },
  });
  const win = Object.assign(new EventTarget(), { localStorage: records });
  Object.assign(globalThis, { window: win, document: new EventTarget() });
  return records;
}

test('draft survives failed save and reload, is account scoped, and clears after acknowledgement', async (t) => {
  const records = browser();
  let state: SaveState | undefined;
  const publish = (_: unknown, value: SaveState) => {
    state = value;
  };
  const sync = new ListSync('a', [list], publish);
  t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 503 }));
  sync.edit(list.id, { name: 'Family' });
  sync.edit(list.id, { items: edit.after.items });
  sync.flush();
  await setImmediate();
  assert.equal(state, 'retry');
  sync.dispose();
  const other = new ListSync('b', [list], publish);
  assert.equal(other.get(list.id)?.name, list.name);
  other.dispose();
  const restored = new ListSync('a', [list], publish);
  t.after(() => restored.dispose());
  assert.equal(restored.get(list.id)?.name, 'Family');
  assert.equal(restored.get(list.id)?.items[0].qty, 2);
  t.mock.restoreAll();
  let sent;
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    sent = JSON.parse(String(init.body));
    return Response.json({ ...list, ...sent });
  });
  restored.flush();
  await setImmediate();
  assert.equal(state, 'saved');
  assert.deepEqual(sent, { name: 'Family', items: edit.after.items, expectedUpdatedAt: list.updatedAt });
  assert.equal(Object.keys(records).filter((key) => key.includes('.pending.')).length, 0);
});

test('a 409 refreshes the list and retries against the new version, preserving the remote tick', async (t) => {
  browser();
  const latest = { ...list, updatedAt: '2026-01-01T00:01:00.000Z', items: [{ ...milk, checked: true }] };
  const sync = new ListSync('a', [list], () => {});
  t.after(() => sync.dispose());
  let writes = 0;
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    if (init.method !== 'PATCH') return Response.json([latest]);
    if (++writes === 1) return Response.json({}, { status: 409 });
    const body = JSON.parse(String(init.body));
    assert.equal(body.expectedUpdatedAt, latest.updatedAt);
    return Response.json({ ...latest, ...body });
  });
  sync.edit(list.id, { items: edit.after.items });
  sync.flush();
  await setImmediate();
  assert.equal(writes, 2);
  assert.deepEqual(sync.get(list.id)?.items, [{ ...milk, qty: 2, checked: true }]);
});

test('overview retrieves every distinct product across page boundaries', async (t) => {
  const sizes: number[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const ids = new URL(url, 'http://localhost').searchParams.get('ids')!.split(',');
    sizes.push(ids.length);
    return Response.json({ items: ids.slice(0, 60).map((goldProductId) => ({ goldProductId })) });
  });
  const ids = Array.from({ length: 301 }, (_, i) => String(i));
  const result = await getListProducts([...ids, ids[0]]);
  assert.deepEqual(sizes, [60, 60, 60, 60, 60, 1]);
  assert.deepEqual(
    result.items.map((item) => item.goldProductId),
    ids,
  );
});

test('editing during a slow save keeps the newer write and uses the acknowledged version', async (t) => {
  browser();
  const sync = new ListSync('a', [list], () => {});
  t.after(() => sync.dispose());
  const writes: string[] = [];
  let release!: () => void;
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    writes.push(body.expectedUpdatedAt);
    if (writes.length === 1) await barrier;
    return Response.json({ ...list, ...body, updatedAt: '2026-01-01T00:01:00.000Z' });
  });
  sync.edit(list.id, { name: 'First' });
  sync.flush();
  await setImmediate();
  sync.edit(list.id, { name: 'Second' });
  release();
  await setImmediate();
  assert.deepEqual(writes, [list.updatedAt, '2026-01-01T00:01:00.000Z']);
  assert.equal(sync.get(list.id)?.name, 'Second');
});

test('a conflicting quantity stays pending until the user resolves it', async (t) => {
  browser();
  let state: SaveState | undefined;
  const sync = new ListSync('a', [list], (_, next) => {
    state = next;
  });
  t.after(() => sync.dispose());
  let writes = 0;
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    if (init.method === 'PATCH') {
      writes++;
      return Response.json({}, { status: 409 });
    }
    return Response.json([{ ...list, items: [{ ...milk, qty: 5 }], updatedAt: '2026-01-01T00:01:00.000Z' }]);
  });
  sync.edit(list.id, { items: edit.after.items });
  sync.flush();
  await setImmediate();
  assert.equal(state, 'conflict');
  sync.resolve(false);
  assert.equal(state, 'saved');
  assert.equal(sync.get(list.id)?.items[0].qty, 5);
  assert.equal(writes, 1);
});

test('a missing price is excluded from coverage, while priced quantities are multiplied', () => {
  const prices = new Map([
    ['milk', 25],
    ['bread', undefined],
  ]);
  assert.deepEqual(
    estimatePrices(
      [
        { id: 'milk', qty: 3 },
        { id: 'bread', qty: 1 },
      ],
      prices,
    ),
    { subtotal: 75, priced: 1 },
  );
});

const moves = [{ original: 'milk', id: 'keeper', name: 'Fresh milk', nameEn: null, imageUrl: null }];

test('guest merges preserve order, totals and outstanding ticks, and refresh the snapshot', () => {
  const other = { ...milk, id: 'other' };
  const result = followListMerges([{ ...milk, checked: true, imageUrl: 'old' }, other, { ...milk, id: 'keeper', qty: 3 }], moves);
  assert.deepEqual(result, [{ ...milk, name: 'Fresh milk', id: 'keeper', qty: 4, imageUrl: undefined, nameEn: undefined }, other]);
  assert.equal(followListMerges(result, moves), result);
  const full = [milk, { ...milk, id: 'keeper', qty: 99 }];
  assert.equal(followListMerges(full, moves), full);
});

test('a stale edit changes the keeper quantity without adding the original twice', () => {
  const before = { ...list, items: followListMerges(list.items, moves) };
  const after = { ...list, items: followListMerges(edit.after.items, moves) };
  const result = mergeEdit(before, { id: list.id, before, after });
  assert.equal(result.conflict, false);
  assert.deepEqual(result.items.map(({ id, qty }) => [id, qty]), [['keeper', 2]]);
});

test('list settings survive concurrent grocery edits and a store can be cleared', () => {
  const remote = { ...list, forKids: true, preferredChainId: 'store-b' };
  const merged = mergeEdit(remote, edit);
  assert.equal(merged.forKids, true);
  assert.equal(merged.preferredChainId, 'store-b');
  assert.equal(merged.items[0].qty, 2);
  const unset = { id: list.id, before: remote, after: { ...remote, preferredChainId: null } };
  assert.equal(mergeEdit(remote, unset).preferredChainId, null);
  assert.equal(mergeEdit({ ...remote, preferredChainId: 'store-c' }, unset).conflict, true);
});
