import type { ICostOverTime, IInflationByChain } from '@smetka/shared-types';

export interface IChainInflationCardProps {
  data: IInflationByChain;
  /** the user's own basket week by week, for their own figure */
  cost?: ICostOverTime;
}
