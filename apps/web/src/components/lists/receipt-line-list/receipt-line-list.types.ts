import type { IReceiptWithLines } from '@smetka/shared-types';

export interface IReceiptLineListProps {
  receipt: IReceiptWithLines;
  /** the scan's Review: a checkbox per matched product (what Save puts on My
   *  products) instead of the product's own actions and link */
  selection?: IReceiptLineSelection;
}

export interface IReceiptLineSelection {
  isSelected: (goldProductId: string) => boolean;
  onToggle: (goldProductId: string) => void;
}
