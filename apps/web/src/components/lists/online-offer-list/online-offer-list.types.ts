import type { IOnlineOffer } from '@smetka/shared-types';

export interface IOnlineOfferListProps {
  offers: IOnlineOffer[];
  /** the card around the block */
  sectionClassName: string;
}
