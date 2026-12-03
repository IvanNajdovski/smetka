import type { CaptureErrorEnum } from '@/hooks/use-capture-flow/use-capture-flow.types';

export interface IQrScanStepProps {
  error?: CaptureErrorEnum;
  /** expo-camera's decoded QR string for a fiscal receipt QR */
  onScanned: (data: string) => void;
}
