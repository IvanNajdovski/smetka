import type { IChainFlyer } from '@smetka/shared-types';

export interface IFlyerLinkListProps {
  flyers: IChainFlyer[];
  chainName: string;
  className?: string;
}
