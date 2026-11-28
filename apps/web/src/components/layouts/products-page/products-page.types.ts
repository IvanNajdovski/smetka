import type { ILandingProductRows } from '@smetka/shared-types';

export interface IProductsPageProps {
  /** the department rows, rendered on the server */
  initialRows?: ILandingProductRows;
}
