import type { IGoldImageSuggestionGroup } from '@smetka/shared-types';

export interface IImageSuggestionCardProps {
  item: IGoldImageSuggestionGroup;
  /** called with the gold product id once every suggestion is decided */
  onResolved: (goldProductId: string) => void;
}

export type TSuggestionDecision = 'accepted' | 'rejected';
