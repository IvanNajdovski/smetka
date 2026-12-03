import type { CaptureErrorEnum } from '@/hooks/use-capture-flow/use-capture-flow.types';

export interface IPhotoStepProps {
  error?: CaptureErrorEnum;
  /** `file://` URI of the captured photo */
  onPhotoTaken: (photoUri: string) => void;
}
