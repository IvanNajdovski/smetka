import type { IChainFlyer } from '@smetka/shared-types';

export interface IFlyerCardProps {
  flyer: IChainFlyer;
  chainName: string;
  // smaller from lg (the hero/chain-page logo box's corner)
  compact?: boolean;
}
