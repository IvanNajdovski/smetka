import type { IChainDirectory } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';
import { localStores } from './home-place';

const directory = {
  chains: [
    {
      chain: { id: 'a' },
      stores: [
        { name: 'Third', city: 'Скопје', lat: 42.1, lng: 21.4 },
        { name: 'First', city: 'Скопје', lat: 42, lng: 21.4 },
        { name: 'Town centre', city: 'Скопје', approximate: true, lat: 42, lng: 21.4 },
        { name: 'No pin', city: 'Скопје' },
        { name: 'Other town', city: 'Битола', lat: 41.03, lng: 21.33 },
      ],
    },
  ],
} as IChainDirectory;
describe('home store selection', () => {
  it('requires an area', () => expect(localStores(directory)).toEqual([]));
  it('uses exact coordinates in the selected town', () => {
    expect(localStores(directory, { town: 'скопје' }).map((s) => s.name)).toEqual(['Third', 'First']);
  });
  it('ranks nearby pins by distance and excludes distant branches', () => {
    expect(localStores(directory, { lat: 42, lng: 21.4 }).map((s) => s.name)).toEqual(['First', 'Third']);
  });
});
