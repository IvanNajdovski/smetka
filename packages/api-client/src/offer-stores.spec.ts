import type { IProductStoreAvailability } from '@smetka/shared-types';
import { expect, it } from 'vitest';

import { offerStores } from './offer-stores';

const chain = { id: 'stokomak', slug: 'stokomak', name: 'Stokomak' };
const stores = (id: string) => [{ id, name: id, approximate: false, price: 1 }];
const base = { chain, of: 81, oneList: false };
const data: IProductStoreAvailability = {
  chains: [{ ...base, stores: stores('regular') }],
  asides: [
    { ...base, stores: stores('reduced'), secondClass: false, shortDated: false, reduced: true },
    { ...base, stores: stores('both'), secondClass: false, shortDated: true, reduced: true },
  ],
};

it("gives each of a chain's rows its own stores", () => {
  expect(offerStores(data, { chain })?.stores[0].id).toBe('regular');
  expect(offerStores(data, { chain, reduced: true })?.stores[0].id).toBe('reduced');
  expect(offerStores(data, { chain, reduced: true, shortDated: {} })?.stores[0].id).toBe('both');
});

it("never shows the regular price's stores for a row it knows nothing about", () => {
  expect(offerStores(data, { chain, secondClass: true })).toBeUndefined();
  expect(offerStores({ chains: data.chains }, { chain, reduced: true })).toBeUndefined();
  expect(offerStores(undefined, { chain })).toBeUndefined();
});
