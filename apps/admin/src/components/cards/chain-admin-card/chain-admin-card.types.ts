import type { IChain, IRunsDayChain } from '@smetka/shared-types';

export interface IChainAdminCardProps {
  chain: IChain;
  /** today's ingest for the chain (the Runs page's day board row), when loaded */
  today?: IRunsDayChain;
}
