import { describe, expect, it } from 'vitest';

import type { IOnlineShop } from '@smetka/shared-types';

import { bestOnlineShop, deliveryCost } from './shop-online.helpers.js';

const offer = (chain: string, goldProductId: string, price: number, shop: Partial<IOnlineShop> = {}) => ({
  goldProductId,
  price,
  url: `https://${chain}/${goldProductId}`,
  chain: { id: chain, slug: chain, name: chain },
  shop: { url: `https://${chain}`, ...shop },
});
const qty = new Map([['a', 2], ['b', 1], ['c', 1], ['d', 1]]);

describe('deliveryCost', () => {
  it('is free from the limit up, the fee below it, unknown without a fee', () => {
    const shop = { url: 'x', deliveryFee: 150, freeDeliveryFrom: 3000 };
    expect(deliveryCost(shop, 2999)).toBe(150);
    expect(deliveryCost(shop, 3000)).toBe(0);
    expect(deliveryCost({ url: 'x', freeDeliveryFrom: 1800 }, 500)).toBeUndefined();
  });
});

describe('bestOnlineShop', () => {
  it('counts quantities and adds delivery', () => {
    const best = bestOnlineShop([offer('r', 'a', 100, { deliveryFee: 150 }), offer('r', 'b', 50.5, { deliveryFee: 150 })], qty, 4);
    expect(best).toMatchObject({ subtotal: 250.5, delivery: 150 });
    expect(best?.items).toHaveLength(2);
  });

  it('shows none with under half of the list or under the smallest order', () => {
    expect(bestOnlineShop([offer('r', 'a', 100)], qty, 4)).toBeUndefined();
    expect(bestOnlineShop([offer('r', 'a', 100, { minOrder: 500 }), offer('r', 'b', 50, { minOrder: 500 })], qty, 4)).toBeUndefined();
    expect(bestOnlineShop([], qty, 4)).toBeUndefined();
  });

  it('shows none when delivery costs more than the products', () => {
    expect(bestOnlineShop([offer('r', 'b', 70, { deliveryFee: 140 })], qty, 1)).toBeUndefined();
  });

  it('takes the most products, then the lowest total with delivery', () => {
    const more = [offer('x', 'a', 10), offer('x', 'b', 10), offer('y', 'a', 90), offer('y', 'b', 90), offer('y', 'c', 90)];
    expect(bestOnlineShop(more, qty, 4)?.chain.id).toBe('y');
    const fees = [
      offer('x', 'a', 60, { deliveryFee: 180 }), offer('x', 'b', 60, { deliveryFee: 180 }),
      offer('y', 'a', 50, { deliveryFee: 100 }), offer('y', 'b', 50, { deliveryFee: 100 }),
    ];
    expect(bestOnlineShop(fees, qty, 4)?.chain.id).toBe('y');
  });
});
