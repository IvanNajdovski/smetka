import type { IChainStore } from '@smetka/shared-types';

export interface IChainStoreListProps {
  chainName: string;
  stores: IChainStore[];
  /** towns with a store, most stores first */
  cities: { city: string; count: number }[];
}
