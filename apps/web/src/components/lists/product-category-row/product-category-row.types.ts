import type { ILandingProductRow } from '@smetka/shared-types';

export interface IProductCategoryRowProps {
  row: ILandingProductRow;
  /** "View all": open the row's department (or subcategory) */
  onViewAll: (categoryId: string) => void;
}
