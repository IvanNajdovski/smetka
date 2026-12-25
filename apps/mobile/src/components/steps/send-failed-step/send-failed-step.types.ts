import type { CaptureErrorEnum } from '@/hooks/use-capture-flow/use-capture-flow.types';

export interface ISendFailedStepProps {
  error: CaptureErrorEnum;
  lines: string[];
  onRetry: () => void;
  onReadOnPhone: () => void;
  onRetake: () => void;
}
