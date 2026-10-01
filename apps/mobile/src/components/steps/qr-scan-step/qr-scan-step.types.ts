export interface IQrScanStepProps {
  error?: string;
  /** expo-camera's decoded QR string for a fiscal receipt QR */
  onScanned: (data: string) => void;
}
