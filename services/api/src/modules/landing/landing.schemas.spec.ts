import {
  landingBrandsQuerySchema,
  landingChainSlugParamSchema,
  landingCompanyDealsQuerySchema,
  landingDealsQuerySchema,
  landingProductsQuerySchema,
  landingSimilarQuerySchema,
  nextListingPage,
  watchlistProductsQuerySchema,
} from '@smetka/validation';
import { describe, expect, it } from 'vitest';

// Every chain slug in use (chains.slug). dm_mk's underscore was refused by
// GET /landing/products' `chain` rule only: dm.mk's new products and its
// chain page's department lists came back 400 while every other chain worked.
const CHAIN_SLUGS = [
  'amaro', 'atanasovski', 'dim', 'dm_mk', 'eurofarm', 'kam', 'kipper', 'montenegro', 'ramstore',
  'spar', 'stokomak', 'tinex', 'vero', 'viola', 'zegin', 'zito', 'zurmarket',
];

describe('chain slug rules accept every chain', () => {
  it.each(CHAIN_SLUGS)('%s', (chain) => {
    expect(landingProductsQuerySchema.safeParse({ chain }).success).toBe(true);
    expect(landingBrandsQuerySchema.safeParse({ chain }).success).toBe(true);
    expect(landingChainSlugParamSchema.safeParse(chain).success).toBe(true);
  });

  it('still refuses anything else', () => {
    expect(landingProductsQuerySchema.safeParse({ chain: 'DM MK' }).success).toBe(false);
    expect(landingProductsQuerySchema.safeParse({ chain: "dm'; --" }).success).toBe(false);
  });
});

describe('listings end after 600 products', () => {
  it.each([
    ['products', landingProductsQuerySchema],
    ['deals', landingDealsQuerySchema],
    ['company deals', landingCompanyDealsQuerySchema],
    ['similar', landingSimilarQuerySchema],
  ])('%s', (_name, schema) => {
    expect(schema.safeParse({ page: '9', pageSize: '60' }).success).toBe(true);
    expect(schema.safeParse({ page: '10', pageSize: '60' }).success).toBe(false);
    expect(schema.safeParse({ page: '49', pageSize: '12' }).success).toBe(true);
    expect(schema.safeParse({ page: '50', pageSize: '12' }).success).toBe(false);
  });

  it("not the user's own followed products", () => {
    expect(watchlistProductsQuerySchema.safeParse({ page: '10', pageSize: '60' }).success).toBe(true);
  });

  it('the apps stop asking at the same place', () => {
    expect(nextListingPage({ page: 48, pageSize: 12, total: 4000 })).toBe(49);
    expect(nextListingPage({ page: 49, pageSize: 12, total: 4000 })).toBeUndefined();
    expect(nextListingPage({ page: 0, pageSize: 12, total: 12 })).toBeUndefined();
    expect(nextListingPage({ page: 0, pageSize: 12, total: 13 })).toBe(1);
  });
});
