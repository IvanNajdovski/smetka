import type { ILandingBrandRef, IProductPage } from '@smetka/shared-types';

/** The brands named over a product's title. A set or pack (any product with contents) names the
 * brands of its linked parts, in the contents' order, once each (Tikveš + Kožuvčanka); its own brand
 * only when no part is linked to a product with a brand. A plain product names its own brand. */
export const setBrands = (data: Pick<IProductPage, 'brand' | 'packContents'>): ILandingBrandRef[] => {
  const parts: ILandingBrandRef[] = [];
  for (const line of data.packContents ?? []) {
    const b = line.product?.brand;
    if (b && !parts.some((x) => x.id === b.id)) parts.push(b);
  }
  if (parts.length) return parts;
  return data.brand ? [data.brand] : [];
};
