import type { IChainDirectoryItem } from '@smetka/shared-types';

export interface IChainStoresCardProps {
  item: IChainDirectoryItem;
  /** the stores to list (the page's search may narrow them); all by default */
  stores?: IChainDirectoryItem['stores'];
  /** open the store list from the start (a search matched its stores) */
  defaultOpen?: boolean;
}

export interface IStoreTown {
  /** undefined: stores without a town, listed last */
  town?: string;
  stores: IChainDirectoryItem['stores'];
}
