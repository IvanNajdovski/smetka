import { describe, expect, it } from 'vitest';

import { TrafficClientEnum as C, TrafficNetworkKindEnum as N } from '@smetka/shared-types';
import { clientOf } from './client-kind.helpers.js';
import { asnOf, HOSTING_ASNS, networkOf } from './network.helpers.js';

describe('clientOf', () => {
  it.each([
    ['SmetkaApp/1.0.0 (Android 35)', C.App],
    ['Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36', C.Android],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 Version/19.1 Mobile/15E148 Safari/604.1', C.Iphone],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36', C.Computer],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', C.Computer],
    ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/143.0 Safari/537.36', C.Script],
    ['python-requests/2.31', C.Script],
    ['okhttp/4.12.0', C.Script],
    ['Mozilla/5.0 (Linux; Android 6.0.1) Chrome/143 Mobile (compatible; Googlebot/2.1)', C.Crawler],
    ['', C.Unknown],
  ])('%s -> %s', (userAgent, client) => expect(clientOf(userAgent)).toBe(client));
});

describe('networks', () => {
  it('reads only a plain network number', () => {
    expect(asnOf({ 'x-visitor-asn': '6821' })).toBe(6821);
    for (const bad of ['', '0', 'AS6821', '6821; drop', '-1', '9999999999']) expect(asnOf({ 'x-visitor-asn': bad })).toBeUndefined();
    expect(asnOf({})).toBeUndefined();
  });

  it.each([
    [6821, N.Provider, 'Makedonski Telekom'],
    [43612, N.Provider, 'A1 Makedonija'],
    [34772, N.Provider, 'Neotel'],
    [24940, N.Hosting, 'Hetzner Online GmbH'],
    [13335, N.Relay, 'Cloudflare (iCloud Private Relay, WARP)'],
    [64512, N.Other, undefined],
  ])('%i', (asn, kind, name) => expect(networkOf(asn)).toEqual(name ? { asn, kind, name } : { asn, kind }));

  it('has a kind for every line, and no relay among the hosts', () => {
    expect(HOSTING_ASNS.length).toBeGreaterThan(1000);
    expect(HOSTING_ASNS.every(Number.isInteger)).toBe(true);
    for (const relay of [13335, 36183, 54113]) expect(HOSTING_ASNS).not.toContain(relay);
  });
});
