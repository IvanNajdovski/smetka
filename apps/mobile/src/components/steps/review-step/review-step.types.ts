export interface IReviewStepProps {
  lines: string[];
  error?: string;
  isUploading: boolean;
  onUpload: () => void;
  onRetake: () => void;
}
