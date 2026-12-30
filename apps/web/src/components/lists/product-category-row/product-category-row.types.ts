import type { ILandingDepartmentRef, ILandingProductRow } from '@smetka/shared-types';

export interface IProductCategoryRowProps {
  row: ILandingProductRow;
  /** the row's own page (locale prefix included), a real link for crawlers
   *  and new tabs; with `subcategory`, that subcategory's */
  hrefOf: (category: ILandingDepartmentRef, subcategory?: ILandingDepartmentRef) => string;
  /** "View all" with a plain click: open the row's department (or
   *  subcategory, or the picked chip's subcategory) in place */
  onViewAll: (category: ILandingDepartmentRef, subcategory?: ILandingDepartmentRef) => void;
  /** the picked subcategory chip (a department row's own filter) */
  subcategoryId?: string;
  onSubcategoryChange?: (subcategoryId: string | undefined) => void;
  /** where a picked chip's products come from: My products' followed ones,
   *  or one brand's (the brand page) */
  followed?: boolean;
  brandId?: string;
  /** the search the rows were made for: a picked chip keeps it */
  q?: string;
}
