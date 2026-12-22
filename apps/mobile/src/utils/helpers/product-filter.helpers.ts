import type { TLandingProductsQuery } from '@smetka/validation';

export type TProductFilter = Pick<
  Partial<TLandingProductsQuery>,
  'q' | 'brandId' | 'departmentId' | 'categoryId' | 'chain' | 'collection'
>;

/** one search continues the other: letters added at the end, or taken off it */
export const isSearchRefined = (previous: string | undefined, next: string | undefined): boolean => {
  const a = previous?.toLocaleLowerCase();
  const b = next?.toLocaleLowerCase();
  return Boolean(a && b) && (a!.startsWith(b!) || b!.startsWith(a!));
};

/** whether the last results may stay up while the next ones load: only while
 *  a search is being refined (мле → млеко). Another search's or category's (brand's, chain's) products
 *  would read as this one's. */
export const canKeepPreviousProducts = (previous: TProductFilter | undefined, next: TProductFilter) =>
  isSearchRefined(previous?.q, next.q) &&
  previous?.brandId === next.brandId &&
  previous?.departmentId === next.departmentId &&
  previous?.categoryId === next.categoryId &&
  previous?.chain === next.chain &&
  previous?.collection === next.collection;
