import type { IMonthlySpending } from '@smetka/shared-types';

export interface IMonthSpendingCardProps {
  month: IMonthlySpending;
  /** the largest month's total, so the bar is relative to it */
  maxTotal: number;
}
