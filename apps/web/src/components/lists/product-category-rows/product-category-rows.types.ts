import type { ILandingDepartmentRef, ILandingProductRow } from '@smetka/shared-types';

export interface IProductCategoryRowsProps {
  rows: ILandingProductRow[];
  isLoading: boolean;
  /** the request failed: says so instead of `emptyText` */
  isError?: boolean;
  /** the rows are departments (with chip rows): the loading placeholder draws chips; default true */
  withChips?: boolean;
  /** the previous rows stay up while the next ones load */
  isStale?: boolean;
  emptyText: string;
  /** each row's "View all" address (locale prefix included); with a
   *  picked subcategory chip, that subcategory's */
  hrefOf: (category: ILandingDepartmentRef, subcategory?: ILandingDepartmentRef) => string;
  /** "View all" with a plain click: open that category (or the picked subcategory) in place */
  onViewAll: (category: ILandingDepartmentRef, subcategory?: ILandingDepartmentRef) => void;
  /** a picked chip's products: My products' followed ones, or one brand's */
  followed?: boolean;
  brandId?: string;
  /** the search the rows were made for: a picked chip keeps it */
  q?: string;
}
