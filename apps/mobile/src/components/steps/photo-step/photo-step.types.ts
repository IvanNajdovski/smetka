export interface IPhotoStepProps {
  error?: string;
  /** `file://` URI of the captured photo */
  onPhotoTaken: (photoUri: string) => void;
}
