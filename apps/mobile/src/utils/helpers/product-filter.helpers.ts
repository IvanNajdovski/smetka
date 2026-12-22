import type { TLandingProductsQuery } from '@smetka/validation';

export type TProductFilter = Pick<
  Partial<TLandingProductsQuery>,
  'q' | 'brandId' | 'departmentId' | 'categoryId' | 'chain' | 'collection'
>;

/** whether the last results may stay up while the next ones load: only while
 *  a search is being refined. Another category's (brand's, chain's) products
 *  would read as this one's. */
export const canKeepPreviousProducts = (previous: TProductFilter | undefined, next: TProductFilter) =>
  Boolean(previous?.q && next.q) &&
  previous?.brandId === next.brandId &&
  previous?.departmentId === next.departmentId &&
  previous?.categoryId === next.categoryId &&
  previous?.chain === next.chain &&
  previous?.collection === next.collection;
