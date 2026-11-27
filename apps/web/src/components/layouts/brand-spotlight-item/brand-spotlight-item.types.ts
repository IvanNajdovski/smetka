import type { ILandingBrandRef } from '@smetka/shared-types';

export interface IBrandSpotlightItemProps {
  brand: ILandingBrandRef;
  /** the section's department chip: those products first in the row */
  departmentId?: string;
  /** the chain page's slug: only this chain's products in the row */
  chain?: string;
}
