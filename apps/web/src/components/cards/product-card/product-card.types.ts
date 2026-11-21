import type { ILandingOffer, ILandingProduct } from '@smetka/shared-types';

export interface IProductCardProps {
  product: ILandingProduct;
  /** every chain's price, cheapest first (deals): one row each, the first
   *  OFFERS_SHOWN then "View more". Without offers the card shows the
   *  product's own price (the hero: the slide's chain, not named). */
  offers?: ILandingOffer[];
  /** the heart for logged-in users (default on; the hero leaves it off) */
  showFollow?: boolean;
}
