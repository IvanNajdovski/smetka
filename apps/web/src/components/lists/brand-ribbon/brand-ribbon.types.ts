import type { ILandingBrandRef } from '@smetka/shared-types';

export interface IBrandRibbonProps {
  brands: ILandingBrandRef[];
  /** the section's accessible name */
  label?: string;
  className?: string;
}
