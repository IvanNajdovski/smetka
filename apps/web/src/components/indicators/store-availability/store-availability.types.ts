import type { ILandingChainRef, ILandingOffer } from '@smetka/shared-types';

export interface IStoreAvailabilityProps {
  availability: NonNullable<ILandingOffer['availability']>;
  /** on the product page: the popover also lists the chain's stores that
   *  hold the product, each with directions */
  stores?: { goldProductId: string; chain: ILandingChainRef };
  /** the word "Availability" beside the pie (the product page, where there's room) */
  withLabel?: boolean;
  className?: string;
}

export interface IStoreAvailabilityStoresProps {
  goldProductId: string;
  chain: ILandingChainRef;
}
