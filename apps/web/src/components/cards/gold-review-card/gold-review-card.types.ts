import type { IReviewGoldProduct } from '@smetka/shared-types';

export interface IGoldReviewCardProps {
  product: IReviewGoldProduct;
  /** called once the product is marked ok/wrong — the page drops it */
  onReviewed: (productId: string) => void;
  /** called after a member was unlinked — the page drops that member */
  onMemberUnlinked: (productId: string, memberId: string) => void;
}
