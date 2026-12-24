import type { IReceipt } from '@smetka/shared-types';

export interface IResultStepProps {
  /** the draft (or a receipt saved before); its lines are fetched here */
  receipt: IReceipt;
  isSaving: boolean;
  hasSaveError: boolean;
  /** keeps the receipt and follows `followIds`; true when it went through */
  onSave: (followIds: string[], notFollowed: string[]) => Promise<boolean>;
  /** after Save: where to go next (My products when something was followed) */
  onSaved: (hasFollowed: boolean) => void;
  onRetake: () => void;
}
