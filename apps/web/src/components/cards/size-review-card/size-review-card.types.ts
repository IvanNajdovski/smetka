import type { ISizeReview } from '@smetka/shared-types';

export interface ISizeReviewCardProps {
  item: ISizeReview;
  /** called once the size is settled — the page drops it */
  onResolved: (goldProductId: string) => void;
}

/** A size as the card edits it: value per piece in g / ml / count. */
export interface ISizeChoice {
  value: number;
  unit: 'g' | 'ml' | 'count';
  packageSize: number;
}
