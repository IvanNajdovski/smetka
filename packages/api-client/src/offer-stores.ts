import type { ILandingOffer, IProductChainStores, IProductStoreAvailability } from '@smetka/shared-types';

/** the stores behind one offer row: a chain's regular price and its
 *  second-class, short-dated and reduced rows each have their own */
export const offerStores = (
  availability: IProductStoreAvailability | undefined,
  offer: Pick<ILandingOffer, 'chain' | 'secondClass' | 'shortDated' | 'reduced'>,
): IProductChainStores | undefined => {
  const isAside = Boolean(offer.secondClass || offer.shortDated || offer.reduced);
  if (!isAside) return availability?.chains.find((c) => c.chain.id === offer.chain.id);
  return availability?.asides?.find(
    (c) =>
      c.chain.id === offer.chain.id &&
      c.secondClass === Boolean(offer.secondClass) &&
      c.shortDated === Boolean(offer.shortDated) &&
      c.reduced === Boolean(offer.reduced),
  );
};
