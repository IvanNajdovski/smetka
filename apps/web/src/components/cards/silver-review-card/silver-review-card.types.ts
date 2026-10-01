import type { ICategoryTreeNode, IReviewSilverProduct } from '@smetka/shared-types';

export interface ISilverReviewCardProps {
  product: IReviewSilverProduct;
  /** the category tree for the "change category" picker */
  categories: ICategoryTreeNode[];
  /** called once the product is marked ok/wrong — the page drops it */
  onReviewed: (productId: string) => void;
}
