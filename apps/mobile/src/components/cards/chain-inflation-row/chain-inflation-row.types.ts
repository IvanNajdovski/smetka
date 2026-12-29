import type { IChainInflation, IChainInflationPeriod } from '@smetka/shared-types';
import type { InflationPickEnum } from '@smetka/api-client';

export interface IChainInflationRowProps {
  chain: IChainInflation;
  /** absent: the chain's prices don't go back that far */
  period?: IChainInflationPeriod;
  /** Home: why this chain is one of the three */
  reason?: InflationPickEnum;
  /** the full screen: how many of the user's products it rests on, and what they cost */
  totalProducts?: number;
}
