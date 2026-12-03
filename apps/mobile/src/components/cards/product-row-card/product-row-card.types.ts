import type { ILandingCompareProduct } from '@smetka/shared-types';
import type { ReactNode } from 'react';

export interface IProductRowCardProps {
  product: ILandingCompareProduct;
  /** more buttons under Add to list (My products' bell) */
  actions?: ReactNode;
}
