import type { ILandingProduct } from '@smetka/shared-types';

/** the corner badge: a promotion's discount (amber), else how far under the
 *  market price it is (teal), else none */
export const productBadge = (product: ILandingProduct): { pct: number; tone: 'promo' | 'saver' } | undefined => {
  if (product.discountPct !== undefined && product.regularPrice !== undefined) {
    return { pct: product.discountPct, tone: 'promo' };
  }
  const saves = product.marketPrice ? Math.round(100 * (1 - product.price / product.marketPrice)) : 0;
  return saves > 0 ? { pct: saves, tone: 'saver' } : undefined;
};
