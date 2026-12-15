import type { IChainFlyer, ILandingPriceLevel, ILandingPriceMoves } from '@smetka/shared-types';

export interface IChainPricePanelProps {
  chainSlug: string;
  priceLevel?: ILandingPriceLevel;
  priceMoves?: ILandingPriceMoves;
  /** the chain's current flyers: only their count, as a link to the chain page */
  flyers?: IChainFlyer[];
}
