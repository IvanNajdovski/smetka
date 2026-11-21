export interface IImagePreviewModalProps {
  // the full-size image URL (relative /uploads/ paths are resolved); null closes the modal
  url: string | null;
  alt?: string;
  onClose: () => void;
}
