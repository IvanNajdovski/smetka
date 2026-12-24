import type { ILandingOffer } from '@smetka/shared-types';

/** a price shown apart from the comparison: unconfirmed (few stores),
 *  second-class produce or short-dated stock. Never "Cheapest", never in the JSON-LD, listed last
 *  (the API sorts them there). */
export const isAsideOffer = (o: ILandingOffer): boolean => Boolean(o.unconfirmed || o.secondClass || o.shortDated);

/** React key for an offer row: a chain can have a regular, a second-class and a short-dated row */
export const offerKey = (o: ILandingOffer): string => `${o.chain.id}${o.secondClass ? ':2' : ''}${o.shortDated ? ':short' : ''}`;

/** the offer that may be called cheapest: the first confirmed, regular
 *  one (the API sorts cheapest first); undefined when every price is an aside */
export const cheapestOffer = (offers: ILandingOffer[]): ILandingOffer | undefined => offers.find((o) => !isAsideOffer(o));
