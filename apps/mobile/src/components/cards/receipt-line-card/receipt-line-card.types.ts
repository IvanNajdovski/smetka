import type { IReceiptLineWithProduct } from '@smetka/shared-types';

export interface IReceiptLineCardProps {
  line: IReceiptLineWithProduct;
  receiptId: string;
  /** the receipt's store, and so its chain, is known: an unmatched line can be matched by hand */
  canMatch: boolean;
}
