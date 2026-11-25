import type { IGoldImageSuggestionGroup } from '@smetka/shared-types';

export interface ICopyrightImageCardProps {
  item: IGoldImageSuggestionGroup;
  /** called once no image of the product is staged any more */
  onResolved: (goldProductId: string) => void;
}
