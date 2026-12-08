import type { IChainDirectoryItem } from '@smetka/shared-types';

export interface IFilteredChain {
  item: IChainDirectoryItem;
  stores: IChainDirectoryItem['stores'];
}

/** the chains a search finds, every typed word in any order: a chain whose
 *  name has them all keeps every store; otherwise only its stores where
 *  each word is in the chain's name or the store's name, address or town
 *  ("vero aerodrom", "скопје рамстор"); chains with none are left out */
export const filterChains = (items: IChainDirectoryItem[], q: string): IFilteredChain[] => {
  const words = q.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items.map((item) => ({ item, stores: item.stores }));
  const hasAll = (...texts: (string | undefined)[]) => {
    const haystack = texts.filter(Boolean).join(' ').toLocaleLowerCase();
    return words.every((word) => haystack.includes(word));
  };
  return items.flatMap((item) => {
    if (hasAll(item.chain.name)) return [{ item, stores: item.stores }];
    const stores = item.stores.filter((s) => hasAll(item.chain.name, s.name, s.address, s.city));
    return stores.length ? [{ item, stores }] : [];
  });
};
