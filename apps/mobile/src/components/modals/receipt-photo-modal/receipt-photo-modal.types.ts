export interface IReceiptPhotoModalProps {
  /** the photos' files, top of the receipt first */
  uris: string[];
  /** the photo shown; undefined: closed */
  index?: number;
  onClose: () => void;
  /** left out once the receipt is read: the photos are then only looked at */
  onRetake?: (index: number) => void;
  onRemove?: (index: number) => void;
}
