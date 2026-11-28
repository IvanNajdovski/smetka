import type { IChainFlyer } from '@smetka/shared-types';

export interface IFlyerListProps {
  flyers: IChainFlyer[];
  chainName: string;
  // smaller cards, closer together, from lg
  compact?: boolean;
}
