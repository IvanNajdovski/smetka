import type { IBrandDistributor } from '@smetka/shared-types';

export interface IBrandDistributorsProps {
  brandId: string;
  /** the brand's brand_distributors rows, MK first */
  distributors: IBrandDistributor[];
}
