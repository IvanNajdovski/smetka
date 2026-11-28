import type { IChainDirectoryItem } from '@smetka/shared-types';

export interface IFilteredChain {
  item: IChainDirectoryItem;
  stores: IChainDirectoryItem['stores'];
}

/** the chains a search finds: a chain whose name matches keeps every store;
 *  otherwise only its stores whose name, address or town match (chains
 *  with none are left out) */
export const filterChains = (items: IChainDirectoryItem[], q: string): IFilteredChain[] => {
  const needle = q.toLocaleLowerCase();
  if (!needle) return items.map((item) => ({ item, stores: item.stores }));
  const has = (text?: string) => Boolean(text && text.toLocaleLowerCase().includes(needle));
  return items.flatMap((item) => {
    if (has(item.chain.name)) return [{ item, stores: item.stores }];
    const stores = item.stores.filter((s) => has(s.name) || has(s.address) || has(s.city));
    return stores.length ? [{ item, stores }] : [];
  });
};
