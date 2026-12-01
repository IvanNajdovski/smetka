import type { IReceiptLineWithProduct } from '@smetka/shared-types';

export interface IReceiptLineSuggestionsProps {
  receiptId: string;
  line: IReceiptLineWithProduct;
}
