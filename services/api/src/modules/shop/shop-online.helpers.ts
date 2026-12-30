import type { IOnlineOffer, IOnlineShop, IShopOnlineOption } from '@smetka/shared-types';

/** a web shop with less of the list than this isn't worth its delivery */
const MIN_SHARE = 0.5;

const round = (n: number) => Math.round(n * 100) / 100;

/** what delivery adds to an order; undefined when the shop's fee isn't known */
export const deliveryCost = (shop: IOnlineShop, subtotal: number): number | undefined =>
  shop.freeDeliveryFrom !== undefined && subtotal >= shop.freeDeliveryFrom ? 0 : shop.deliveryFee;

/**
 * The one web shop to order the list from: with at least half of its
 * products and an order it delivers (its minimum) for less than the products
 * cost, the most products first,
 * then the lowest total with delivery (an unknown fee after a known one).
 */
export const bestOnlineShop = (
  offers: (IOnlineOffer & { goldProductId: string })[],
  qty: Map<string, number>,
  productCount: number,
): IShopOnlineOption | undefined => {
  const byChain = new Map<string, IShopOnlineOption>();
  for (const o of offers) {
    const option = byChain.get(o.chain.id) ?? { chain: o.chain, shop: o.shop, items: [], subtotal: 0 };
    byChain.set(o.chain.id, option);
    const quantity = qty.get(o.goldProductId) ?? 1;
    option.items.push({ goldProductId: o.goldProductId, price: o.price, quantity, url: o.url });
    option.subtotal = round(option.subtotal + o.price * quantity);
  }
  const options = [...byChain.values()]
    .filter((o) => o.items.length >= productCount * MIN_SHARE && o.subtotal >= (o.shop.minOrder ?? 0))
    .map((o) => ({ ...o, delivery: deliveryCost(o.shop, o.subtotal) }))
    // delivery dearer than the products is no way to shop
    .filter((o) => (o.delivery ?? 0) <= o.subtotal);
  options.sort(
    (a, b) =>
      b.items.length - a.items.length ||
      Number(a.delivery === undefined) - Number(b.delivery === undefined) ||
      a.subtotal + (a.delivery ?? 0) - (b.subtotal + (b.delivery ?? 0)),
  );
  return options[0];
};
