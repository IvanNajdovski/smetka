import type { IReceiptWorthToday } from '@smetka/shared-types';

export interface IReceiptWorthTodayProps {
  worth: IReceiptWorthToday;
  /** the receipt's chain ("at Vero"); left out for all receipts together */
  chainName?: string;
  /** the big version at the top of Receipts */
  isSummary?: boolean;
  /** a receipt page's panel, with the other chains */
  isDetail?: boolean;
}
