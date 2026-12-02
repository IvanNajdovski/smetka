import type { ReactNode } from 'react';
import type { ILandingOffer, ILandingProduct } from '@smetka/shared-types';

export interface IProductCardProps {
  product: ILandingProduct;
  /** every chain's price, cheapest first (deals): one row each, the first
   *  OFFERS_SHOWN then "View more". Without offers the card shows the
   *  product's own price (the hero: the slide's chain, not named). */
  offers?: ILandingOffer[];
  /** the "Add to list" button (default on) */
  showListButton?: boolean;
  /** a row of actions under the card (My products: the bell and Remove) */
  footer?: ReactNode;
}
