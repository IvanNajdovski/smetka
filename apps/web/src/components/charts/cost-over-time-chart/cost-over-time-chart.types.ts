import type { ICostOverTime } from '@smetka/shared-types';

export interface ICostOverTimeChartProps {
  data: ICostOverTime;
  /** names what is priced ("your receipts", "this receipt") in the title */
  title: string;
}
