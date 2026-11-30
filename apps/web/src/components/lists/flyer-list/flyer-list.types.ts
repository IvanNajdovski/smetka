import type { IChainFlyer } from '@smetka/shared-types';

export interface IFlyerListProps {
  flyers: IChainFlyer[];
  chainName: string;
  // larger cards from lg, centred
  large?: boolean;
}
