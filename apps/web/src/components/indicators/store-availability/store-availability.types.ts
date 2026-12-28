import type { ILandingOffer } from '@smetka/shared-types';

export interface IStoreAvailabilityProps {
  availability: NonNullable<ILandingOffer['availability']>;
  /** on the product page: the popover also lists the stores behind this
   *  offer row, each with directions */
  stores?: { goldProductId: string; offer: ILandingOffer };
  /** the word "Availability" beside the pie (the product page, where there's room) */
  withLabel?: boolean;
  className?: string;
}

export interface IStoreAvailabilityStoresProps {
  goldProductId: string;
  offer: ILandingOffer;
}
