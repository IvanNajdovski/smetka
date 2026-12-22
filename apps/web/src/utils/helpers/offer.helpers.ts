import type { ILandingOffer } from '@smetka/shared-types';

/** a price shown apart from the comparison: unconfirmed (few stores) or
 *  second-class produce. Never "Cheapest", never in the JSON-LD, listed last
 *  (the API sorts them there). */
export const isAsideOffer = (o: ILandingOffer): boolean => Boolean(o.unconfirmed || o.secondClass);

/** React key for an offer row: a chain can have a regular and a second-class row */
export const offerKey = (o: ILandingOffer): string => `${o.chain.id}${o.secondClass ? ':2' : ''}`;

/** the offer that may be called cheapest: the first confirmed, regular-grade
 *  one (the API sorts cheapest first); undefined when every price is an aside */
export const cheapestOffer = (offers: ILandingOffer[]): ILandingOffer | undefined => offers.find((o) => !isAsideOffer(o));
