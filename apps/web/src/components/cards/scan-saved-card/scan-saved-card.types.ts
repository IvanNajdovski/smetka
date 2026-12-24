import type { IReceiptWithLines } from '@smetka/shared-types';

export interface IScanSavedCardProps {
  receipt: IReceiptWithLines | undefined;
  /** products this Save put on My products */
  addedCount: number;
  onOpenMine: () => void;
}
