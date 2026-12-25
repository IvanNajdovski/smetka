import type { CaptureErrorEnum, IReceiptPhoto } from '@/hooks/use-capture-flow/use-capture-flow.types';

export interface IScanStepProps {
  /** a photo of the items is taken: the camera now looks for the code */
  isCodeNext: boolean;
  /** the photos taken so far */
  photoCount: number;
  error?: CaptureErrorEnum;
  onCodeScanned: (data: string) => void;
  onPhotoTaken: (photo: IReceiptPhoto) => void;
  /** a long receipt: one more photo before the code */
  onAddPhoto: () => void;
  /** the last photo again */
  onRetake: () => void;
}
