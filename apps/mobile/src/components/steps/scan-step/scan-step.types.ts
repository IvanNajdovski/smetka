import type { CaptureErrorEnum, IReceiptPhoto } from '@/hooks/use-capture-flow/use-capture-flow.types';

export interface IScanStepProps {
  /** the photos are taken: the camera now looks for the code */
  isCodeNext: boolean;
  /** the phone is reading the photo just taken */
  isChecking: boolean;
  /** several photos, until the user says that was the last */
  isLong: boolean;
  /** the files of the photos taken so far */
  photoUris: string[];
  /** the photo the next one replaces */
  retakeIndex?: number;
  error?: CaptureErrorEnum;
  onCodeScanned: (data: string) => void;
  onPhotoTaken: (photo: IReceiptPhoto) => void;
  /** a long receipt: one more photo before the code */
  onAddPhoto: () => void;
  onLongChange: (isLong: boolean) => void;
  onPhotosDone: () => void;
  onRetake: (index: number) => void;
  /** changed their mind about taking it again */
  onKeepPhoto: () => void;
  onRemovePhoto: (index: number) => void;
}
