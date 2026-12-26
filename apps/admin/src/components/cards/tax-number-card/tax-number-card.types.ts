import type { ITaxNumberReviewItem } from '@smetka/shared-types';

export interface ITaxNumberCardProps {
  item: ITaxNumberReviewItem;
  onResolved: (key: string) => void;
}
