import type { IReceiptPhotoItem } from '@/components/lists/receipt-photo-list/receipt-photo-list.types';

export interface IReceiptPhotoModalProps {
  photos: IReceiptPhotoItem[];
  /** the photo shown */
  index: number;
  onClose: () => void;
  /** left out once the receipt is read: the photos are then only looked at */
  onReplace?: (index: number) => void;
  onRemove?: (index: number) => void;
}
