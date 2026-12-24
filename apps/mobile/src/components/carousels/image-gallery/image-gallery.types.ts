export interface IImageGalleryProps {
  imageUrls: string[];
  name: string;
  productId: string;
  /** default: the product page's */
  height?: number;
}
