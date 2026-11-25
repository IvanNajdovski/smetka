import type { ILandingBrandRef } from '@smetka/shared-types';

export interface IBrandRibbonProps {
  brands: ILandingBrandRef[];
  /** the section's accessible name */
  label?: string;
  className?: string;
  /** `band`: the tilted dark band (all brands, bottom of the home page);
   *  `inline`: flat chips with faded ends, inside a hero slide */
  variant?: 'band' | 'inline';
}
