import { landingBrandsQuerySchema, landingChainSlugParamSchema, landingProductsQuerySchema } from '@smetka/validation';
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
