import { describe, expect, it } from 'vitest';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { loadOnlineOffers } from './online-shops.queries.js';

const shop = {
  shop_url: 'https://amaro.mk/shop/',
  free_delivery_from: 1500,
  delivery_fee: 160,
  min_order: null,
  delivery_days_min: 1,
  delivery_days_max: 3,
  terms_url: null,
};
const row = (slug: string, more: object) => ({
  ...shop,
  chain_id: slug,
  slug,
  name: slug,
  logo_url: null,
  logo_on_dark: false,
  prices_in_list: false,
  url: null,
  price: null,
  regular: null,
  ...more,
});
const dbOf = (rows: unknown[]) => ({ execute: async () => rows }) as unknown as TDrizzleDB;

describe('loadOnlineOffers', () => {
  it('splits shops with a price from chains whose price list is their shop', async () => {
    const { offers, listChains } = await loadOnlineOffers(
      dbOf([row('amaro', { url: 'https://amaro.mk/p', price: 600, regular: 750 }), row('eurofarm', { prices_in_list: true })]),
      'g',
    );
    expect([...listChains]).toEqual(['eurofarm']);
    expect(offers).toHaveLength(1);
    expect(offers[0]).toMatchObject({
      chain: { slug: 'amaro' },
      price: 600,
      regularPrice: 750,
      shop: { freeDeliveryFrom: 1500, deliveryFee: 160, deliveryDays: { min: 1, max: 3 } },
    });
  });

  it('leaves unknown terms and an equal regular price out', async () => {
    const { offers } = await loadOnlineOffers(
      dbOf([row('zegin', { url: 'u', price: 50, regular: 50, delivery_fee: null, delivery_days_min: null })]),
      'g',
    );
    expect(offers[0].regularPrice).toBeUndefined();
    expect(offers[0].shop.deliveryFee).toBeUndefined();
    expect(offers[0].shop.deliveryDays).toBeUndefined();
  });
});
