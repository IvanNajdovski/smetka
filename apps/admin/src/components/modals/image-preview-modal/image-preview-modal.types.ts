export interface IImagePreviewModalProps {
  // the full-size image URL (relative /uploads/ paths are resolved); null closes the modal
  url: string | null;
  alt?: string;
  onClose: () => void;
  /** shows a Remove button (with a confirm step) under the image */
  onRemove?: () => void;
  /** the remove request is in flight */
  removing?: boolean;
  /** why the last remove failed */
  removeError?: string;
}
