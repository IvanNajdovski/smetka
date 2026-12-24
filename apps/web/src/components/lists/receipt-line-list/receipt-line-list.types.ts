import type { IReceiptWithLines } from '@smetka/shared-types';

export interface IReceiptLineListProps {
  receipt: IReceiptWithLines;
  /** open every unmatched line's suggestions at once (the scan result) */
  openUnmatched?: boolean;
  /** the scan's Review: a checkbox per matched product (what Save puts on My
   *  products) under one switch, instead of the product's own actions and link */
  selection?: IReceiptLineSelection;
}

export interface IReceiptLineSelection {
  isSelected: (goldProductId: string) => boolean;
  onToggle: (goldProductId: string) => void;
  onToggleAll: (isAll: boolean) => void;
  pickedCount: number;
}
