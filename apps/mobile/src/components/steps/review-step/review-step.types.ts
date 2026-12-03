import type { CaptureErrorEnum } from '@/hooks/use-capture-flow/use-capture-flow.types';

export interface IReviewStepProps {
  lines: string[];
  error?: CaptureErrorEnum;
  isUploading: boolean;
  onUpload: () => void;
  onRetake: () => void;
}
