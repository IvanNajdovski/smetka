import type { ILandingProductRows, ILandingProductsPage } from '@smetka/shared-types';

export interface IProductsPageProps {
  /** the department rows ("All"), rendered on the server */
  initialRows?: ILandingProductRows;
  /** on a /categories page: that department's subcategory rows */
  initialDepartmentRows?: ILandingProductRows;
  /** on a subcategory page: the first page of its grid */
  initialGrid?: { categoryId: string; page: ILandingProductsPage };
}
