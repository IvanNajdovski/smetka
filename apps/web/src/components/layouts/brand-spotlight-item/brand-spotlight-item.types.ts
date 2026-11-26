import type { ILandingBrandRef } from '@smetka/shared-types';

export interface IBrandSpotlightItemProps {
  brand: ILandingBrandRef;
  /** the section's department chip: products and category chips in it only */
  departmentId?: string;
}
