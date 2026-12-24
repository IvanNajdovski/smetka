import type { ILandingCompareProduct, IProductPage } from '@smetka/shared-types';

/** a listed product as its page: name, photos and every chain's price are
 *  already there, so the page can show them before its own request answers */
export const pageFromListed = (product: ILandingCompareProduct): IProductPage => ({
  goldProductId: product.goldProductId,
  name: product.name,
  nameEn: product.nameEn,
  imageUrls: product.imageUrls,
  offers: product.offers,
  marketPrice: product.marketPrice,
});
