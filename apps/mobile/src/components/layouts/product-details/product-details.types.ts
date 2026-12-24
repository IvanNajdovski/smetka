import type { ILandingCompareProduct } from '@smetka/shared-types';

export interface IProductDetailsProps {
  goldProductId: string;
  /** the product as a list already has it (the scanner): shown until the
   *  page's own request answers, and kept when that fails */
  listed?: ILandingCompareProduct;
  /** the product was merged into this one; left out: its page opens */
  onMerged?: (goldProductId: string) => void;
  /** a shorter photo where the prices should show without scrolling (the scanner) */
  photoHeight?: number;
}
