import type { IReceipt } from '@smetka/shared-types';

export interface IResultStepProps {
  /** the draft (or a receipt saved before); its lines are fetched here */
  receipt: IReceipt;
  /** the scan's photos, to compare with the lines */
  photoUris: string[];
  /** what the phone read off the photo; empty when Gemini read it */
  scannedLines: string[];
  isSaving: boolean;
  hasSaveError: boolean;
  /** keeps the receipt and follows its products but `notFollowed` */
  onSave: (notFollowed: string[]) => void;
  onRetake: () => void;
}
