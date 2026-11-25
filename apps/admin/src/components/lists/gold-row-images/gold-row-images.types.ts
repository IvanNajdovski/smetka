import type { IAdminGoldImage } from '@smetka/shared-types';

export interface IGoldRowImagesProps {
  productId: string;
  productName: string;
  /** every image of the product, in display order */
  images: IAdminGoldImage[];
}
