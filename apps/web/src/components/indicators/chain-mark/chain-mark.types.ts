import type { CHAIN_MARK_SIZE } from './chain-mark.constants';

export interface IChainMarkProps {
  logoUrl?: string;
  logoOnDark?: boolean;
  /** shown as an initial when there is no logo */
  name?: string;
  /** sm: a list row (24px), lg: a receipt card (44px), xl: a page title */
  size?: keyof typeof CHAIN_MARK_SIZE;
}
