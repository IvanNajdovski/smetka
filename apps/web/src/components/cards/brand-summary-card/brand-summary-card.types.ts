import type { IBrandPage } from '@smetka/shared-types';

export interface IBrandSummaryCardProps {
  /** GET /landing/brands/:id */
  page: IBrandPage;
  className?: string;
}
