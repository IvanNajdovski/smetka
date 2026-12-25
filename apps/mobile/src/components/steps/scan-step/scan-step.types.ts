import type { CaptureErrorEnum, IReceiptPhoto } from '@/hooks/use-capture-flow/use-capture-flow.types';

export interface IScanStepProps {
  /** the receipt's code is read: the camera now takes the photo */
  hasCode: boolean;
  error?: CaptureErrorEnum;
  onCodeScanned: (data: string) => void;
  onPhotoTaken: (photo: IReceiptPhoto) => void;
}
