import type { ProductListSkeletonVariantEnum } from './product-list-skeleton.constants';

export interface IProductListSkeletonProps {
  variant: ProductListSkeletonVariantEnum;
  /** Rows: draw each row's subcategory chip row (department rows have one,
   *  an open department's subcategory rows don't); default true */
  withChips?: boolean;
}
