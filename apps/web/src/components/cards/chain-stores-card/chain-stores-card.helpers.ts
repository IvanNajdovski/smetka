import type { IChainStore } from '@smetka/shared-types';

import type { IStoreTown } from './chain-stores-card.types';

/** stores grouped by town, most stores first; stores without a town last */
export const groupByTown = (stores: IChainStore[]): IStoreTown[] => {
  const byTown = new Map<string | undefined, IChainStore[]>();
  for (const s of stores) {
    const list = byTown.get(s.city) ?? [];
    list.push(s);
    byTown.set(s.city, list);
  }
  return [...byTown.entries()]
    .map(([town, list]) => ({ town, stores: list }))
    .sort((a, b) => {
      if (a.town === undefined) return 1;
      if (b.town === undefined) return -1;
      return b.stores.length - a.stores.length || a.town.localeCompare(b.town, 'mk');
    });
};
