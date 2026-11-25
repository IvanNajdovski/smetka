export interface IImageUploadButtonProps {
  /** the gold product the image goes to */
  productId: string;
  productName: string;
  /** the product already has images (new ones are added after them) */
  hasImages?: boolean;
}
