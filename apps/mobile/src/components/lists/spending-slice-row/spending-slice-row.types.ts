import type { IChainLogoChain } from '@/components/indicators/chain-logo/chain-logo.types';
import type { ISpendingSlice } from '@/components/charts/spending-ring/spending-ring.types';

export interface ISpendingSliceRowProps {
  slice: ISpendingSlice;
  /** a market's logo */
  chain?: IChainLogoChain;
  isSelected: boolean;
  /** a tap opens what it holds instead of picking it */
  opens: boolean;
  onPress: () => void;
}
