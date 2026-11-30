import type { IChainFlyer } from '@smetka/shared-types';

export interface IFlyerCardProps {
  flyer: IChainFlyer;
  chainName: string;
  // larger from lg (the hero/chain-page box, where the flyers stand in for the logo)
  large?: boolean;
}
