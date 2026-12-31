import type { IMonthlySpending } from '@smetka/shared-types';

import type { IRingSpan } from '@/components/charts/spending-ring/spending-ring.types';

export interface ISpendingBreakdownCardProps {
  /** the months with receipts, newest first */
  months: IMonthlySpending[];
}

/** where the ring is: a category's subcategories, or what "other" adds up */
export interface ISpendingView {
  departmentId?: string;
  /** how many times "other" was opened */
  rest: number;
  /** the tapped part's place, which this one unfolds from */
  from?: IRingSpan;
}

export enum SpendingSplitEnum {
  Markets = 'markets',
  Categories = 'categories',
}
