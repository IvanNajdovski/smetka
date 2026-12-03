export interface IImagePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string;
  title: string;
  /** shows "Open the product page" under the photo */
  productId?: string;
}
