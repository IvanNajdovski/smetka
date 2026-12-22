import type { IReceiptLineWithProduct } from '@smetka/shared-types';

export interface IReceiptLineCardProps {
  line: IReceiptLineWithProduct;
  receiptId: string;
  /** the receipt's chain is known (its branch may not be): a line can be matched by hand, or its product changed */
  canMatch: boolean;
  /** a scan's Save follows the ticked products: the heart on a matched line (absent: no heart) */
  isSelected?: boolean;
  onToggleSelected?: () => void;
}
