import type { ICostOverTime } from '@smetka/shared-types';

export interface ICostOverTimeChartProps {
  data: ICostOverTime;
  /** what is priced: this receipt, or all of them */
  title: string;
}

/** Theme tokens (global.css) the chart is drawn in. */
export type TChartToken = 'foreground' | 'slate' | 'line' | 'background' | 'danger' | 'teal';
