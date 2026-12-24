import type { IReceipt } from '@smetka/shared-types';

export interface IResultStepProps {
  /** the draft (or a receipt saved before); its lines are fetched here */
  receipt: IReceipt;
  /** what was read off the photo */
  scannedLines: string[];
  isSaving: boolean;
  hasSaveError: boolean;
  /** keeps the receipt and follows its products but `notFollowed` */
  onSave: (notFollowed: string[]) => void;
  onRetake: () => void;
}
