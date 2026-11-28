import type { ILandingProductRow } from '@smetka/shared-types';

export interface IProductCategoryRowProps {
  row: ILandingProductRow;
  /** the row's own page (locale prefix included), a real link for crawlers and new tabs */
  href: string;
  /** "View all" with a plain click: open the row's department (or subcategory) in place */
  onViewAll: (categoryId: string) => void;
}
