import type { IEnglishNameReview } from '@smetka/shared-types';

export interface IEnglishNameCardProps {
  item: IEnglishNameReview;
  /** called once the name is kept or replaced — the page drops it */
  onResolved: (silverProductId: string) => void;
}
