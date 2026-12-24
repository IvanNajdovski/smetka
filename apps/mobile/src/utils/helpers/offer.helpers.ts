import type { ILandingOffer } from '@smetka/shared-types';

/** a price shown apart from the comparison, never "Cheapest": unconfirmed (few
 *  stores), second-class produce, short-dated or reduced stock (same rule as apps/web) */
export const isAsideOffer = (o: ILandingOffer): boolean => Boolean(o.unconfirmed || o.secondClass || o.shortDated || o.reduced);

/** key for an offer row: a chain can have a regular, a second-class, a short-dated and a reduced row */
export const offerKey = (o: ILandingOffer): string =>
  `${o.chain.id}${o.secondClass ? ':2' : ''}${o.shortDated ? ':short' : ''}${o.reduced ? ':reduced' : ''}`;
