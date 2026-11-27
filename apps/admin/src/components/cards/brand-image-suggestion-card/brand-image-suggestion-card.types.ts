import type { IBrandImageSuggestionGroup } from '@smetka/shared-types';

export interface IBrandImageSuggestionCardProps {
  item: IBrandImageSuggestionGroup;
  /** called with the brand id once every suggestion is decided */
  onResolved: (brandId: string) => void;
}

export type TBrandSuggestionDecision = 'accepted' | 'rejected';
