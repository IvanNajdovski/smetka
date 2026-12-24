import type { IReceiptLineWithProduct } from '@smetka/shared-types';

export interface IReceiptLineCardProps {
  line: IReceiptLineWithProduct;
  receiptId: string;
  /** the receipt's chain is known (its branch may not be): a line can be matched by hand, or its product changed */
  canMatch: boolean;
  /** whether its product choices are open, when the parent decides (the scan's Review: one line at a time) */
  picking?: { isOpen: boolean; onToggle: () => void };
  /** the scan's Review: a checkbox (what Save puts on My products) in place of the product's own actions */
  selection?: { isSelected: boolean; onToggle: () => void };
}
