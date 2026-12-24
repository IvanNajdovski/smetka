import type { ILandingOffer } from '@smetka/shared-types';

/** a price shown apart from the comparison, never "Cheapest": unconfirmed (few
 *  stores), second-class produce or short-dated stock (same rule as apps/web) */
export const isAsideOffer = (o: ILandingOffer): boolean => Boolean(o.unconfirmed || o.secondClass || o.shortDated);

/** key for an offer row: a chain can have a regular, a second-class and a short-dated row */
export const offerKey = (o: ILandingOffer): string =>
  `${o.chain.id}${o.secondClass ? ':2' : ''}${o.shortDated ? ':short' : ''}`;
