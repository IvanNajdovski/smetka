import type { IListingCheck } from '@smetka/shared-types';

export interface IListingCheckCardProps {
  item: IListingCheck;
  /** called once the listing is approved or split off — the page drops it */
  onResolved: (silverProductId: string) => void;
}
