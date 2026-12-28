import type { IChainDirectory } from '@smetka/shared-types';
import { describe, expect, it } from 'vitest';
import { localStores, NEARBY_KM } from './home-place';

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
  it('reaches past the town, nearest first, up to the limit', () => {
    const at = (name: string, km: number, city: string) => ({ name, city, lat: 42 + km / 111, lng: 21.4 });
    const wide = {
      chains: [
        {
          chain: { id: 'a' },
          stores: [
            at('Too far', NEARBY_KM + 5, 'Велес'),
            at('Next town', NEARBY_KM - 5, 'Куманово'),
            at('In town', 0, 'Скопје'),
          ],
        },
      ],
    } as IChainDirectory;
    expect(localStores(wide, { town: 'Скопје' }).map((s) => s.name)).toEqual(['In town', 'Next town']);
    expect(localStores(wide, { lat: 42, lng: 21.4 }).map((s) => s.name)).toEqual(['In town', 'Next town']);
    expect(localStores(wide, { town: 'Охрид' })).toEqual([]);
  });
  it("a chain's own map: all of its stores however far, and no other chain's", () => {
    const two = {
      chains: [...directory.chains, { chain: { id: 'b' }, stores: [{ name: 'B', city: 'Битола', lat: 41.03, lng: 21.34 }] }],
    } as IChainDirectory;
    const names = (chainId: string, place: Parameters<typeof localStores>[1]) =>
      localStores(two, place, chainId).map((s) => s.name);
    expect(names('a', { lat: 42, lng: 21.4 })).toEqual(['First', 'Third', 'Other town']);
    // none in the picked town: measured from the town all the same
    expect(names('b', { town: 'Скопје' })).toEqual(['B']);
    expect(names('b', undefined)).toEqual([]);
  });
  it('ranks nearby pins by distance and excludes distant branches', () => {
    expect(localStores(directory, { lat: 42, lng: 21.4 }).map((s) => s.name)).toEqual(['First', 'Third']);
  });
});
