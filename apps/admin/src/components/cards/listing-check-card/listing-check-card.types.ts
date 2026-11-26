import type { IListingCheckGroup } from '@smetka/shared-types';

export interface IListingCheckCardProps {
  item: IListingCheckGroup;
  /** called once every open listing is approved or split off — the page drops the card */
  onResolved: (goldProductId: string) => void;
}
