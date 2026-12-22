import type { IReceiptSummary } from '@smetka/shared-types';

export interface IReceiptSummaryCardProps {
  receipt: IReceiptSummary;
  /** links the card to the receipt's page (the Receipts list) */
  href?: string;
}
