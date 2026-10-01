import type { IReceipt } from '@smetka/shared-types';

export interface IResultStepProps {
  receipt: IReceipt;
  onViewReceipt: () => void;
  onScanAnother: () => void;
  onRetake: () => void;
  onClose: () => void;
}
