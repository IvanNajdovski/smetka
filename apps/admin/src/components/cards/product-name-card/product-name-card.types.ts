import type { IProductNameReview } from '@smetka/shared-types';

export interface IProductNameCardProps {
  item: IProductNameReview;
  /** called once the name is kept or replaced — the page drops it */
  onResolved: (silverProductId: string) => void;
}
