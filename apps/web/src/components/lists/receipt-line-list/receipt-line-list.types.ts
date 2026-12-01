import type { IReceiptWithLines } from '@smetka/shared-types';

export interface IReceiptLineListProps {
  receipt: IReceiptWithLines;
  /** open every unmatched line's suggestions at once (the scan result) */
  openUnmatched?: boolean;
  /** the scan result: a heart checkbox per matched product (what Save follows)
   *  instead of the follow button */
  selection?: IReceiptLineSelection;
}

export interface IReceiptLineSelection {
  isSelected: (goldProductId: string) => boolean;
  onToggle: (goldProductId: string) => void;
}
