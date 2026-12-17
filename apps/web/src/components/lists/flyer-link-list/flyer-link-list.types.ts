import type { IChainFlyer } from '@smetka/shared-types';

export interface IFlyerLinkListProps {
  flyers: IChainFlyer[];
  chainName: string;
  /** the viewer's address is /chains/<slug>/flyers/<id> */
  chainSlug: string;
  className?: string;
}
