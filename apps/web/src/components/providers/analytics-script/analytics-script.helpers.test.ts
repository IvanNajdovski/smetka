import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BEFORE_SEND } from './analytics-script.helpers';

type TPayload = { url?: string; referrer?: string; name?: string } | undefined;
const hook = (): ((type: string, payload: TPayload) => TPayload | false) => {
  const window: Record<string, unknown> = {};
  new Function('window', BEFORE_SEND)(window);
  return window.smetkaBeforeSend as (type: string, payload: TPayload) => TPayload | false;
};

test('drops page views of account pages, keeps their events', () => {
  const send = hook();
  assert.equal(send('event', { url: '/login' }), false);
  assert.equal(send('event', { url: '/en/signup' }), false);
  assert.equal(send('event', { url: '/my-products' }), false);
  assert.deepEqual(send('event', { url: '/login', name: 'login' }), { url: '/login', name: 'login' });
  assert.deepEqual(send('event', { url: '/list' }), { url: '/list' });
});

test('masks share tokens and saved list ids in url and referrer', () => {
  const send = hook();
  assert.deepEqual(send('event', { url: '/list/shared/AbC_123-xyz' }), { url: '/list/shared' });
  assert.deepEqual(send('event', { url: '/sq/list/shared/AbC_123-xyz', name: 'shared-list-open' }), {
    url: '/sq/list/shared',
    name: 'shared-list-open',
  });
  assert.deepEqual(send('event', { url: '/list/0b7e1d2a-1111-4c3d-9e8f-123456789abc' }), { url: '/list/id' });
  assert.deepEqual(send('event', { url: '/products', referrer: 'https://smetka.mk/list/shared/tok123' }), {
    url: '/products',
    referrer: 'https://smetka.mk/list/shared',
  });
});
