import type { IProductStore } from '@smetka/shared-types';

// a chain's stores grouped by town, in the order the API sent them (town, name)
export const groupByCity = (stores: IProductStore[], otherLabel: string): [string, IProductStore[]][] => {
  const groups = new Map<string, IProductStore[]>();
  for (const s of stores) {
    const city = s.city ?? otherLabel;
    groups.set(city, [...(groups.get(city) ?? []), s]);
  }
  return [...groups.entries()];
};
