import assert from 'node:assert/strict';
import test from 'node:test';

import { LivePlaceServices, LivePlaceStatusEnum } from './live-place.services';

type TAnswer = { latitude: number; longitude: number; accuracy: number } | 'denied' | 'timeout';

const stored = new Map<string, string>();
let answer: TAnswer = 'timeout';
const position = (ok: (p: { coords: object }) => void, fail: (e: object) => void) =>
  typeof answer === 'string' ? fail({ code: answer === 'denied' ? 1 : 3, PERMISSION_DENIED: 1 }) : ok({ coords: answer });

Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { geolocation: { getCurrentPosition: position } } });
Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: { localStorage: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v) } },
});

const bitola = { latitude: 41.031, longitude: 21.335, accuracy: 50 };
const providerInSkopje = { latitude: 41.9965, longitude: 21.4314, accuracy: 30_000 };

test('near me follows the browser and never takes a rough guess', async () => {
  answer = providerInSkopje;
  await LivePlaceServices.refresh();
  assert.deepEqual(LivePlaceServices.get(), { status: LivePlaceStatusEnum.NotFound });

  answer = bitola;
  await LivePlaceServices.refresh();
  assert.deepEqual(LivePlaceServices.get().point, { lat: 41.031, lng: 21.335 });

  // a rough answer or none later keeps the good one
  answer = providerInSkopje;
  await LivePlaceServices.refresh();
  assert.deepEqual(LivePlaceServices.get().point, { lat: 41.031, lng: 21.335 });

  // a few steps keep the point, another part of town moves it
  const before = LivePlaceServices.get().point;
  answer = { ...bitola, latitude: 41.032 };
  await LivePlaceServices.refresh();
  assert.equal(LivePlaceServices.get().point, before);
  answer = { ...bitola, latitude: 41.05 };
  await LivePlaceServices.refresh();
  assert.deepEqual(LivePlaceServices.get().point, { lat: 41.05, lng: 21.335 });
});

test('a trip goes back to where it started', () => {
  LivePlaceServices.hold({ lat: 41.031, lng: 21.335 });
  assert.equal(LivePlaceServices.resumeTrip(), true);
  assert.deepEqual(LivePlaceServices.get().point, { lat: 41.031, lng: 21.335 });
});

test('denied drops the position', async () => {
  answer = 'denied';
  await LivePlaceServices.refresh();
  assert.deepEqual(LivePlaceServices.get(), { status: LivePlaceStatusEnum.Denied });
});
