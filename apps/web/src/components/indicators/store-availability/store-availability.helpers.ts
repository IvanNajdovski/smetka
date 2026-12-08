import type { IProductStore } from '@smetka/shared-types';

// a chain's stores grouped by town, the town with the most of them first
// (Skopje before Kriva Palanka), ties by name; stores without a town
// ("Other") last. Within a town, the order the API sent (by name)
export const groupByCity = (stores: IProductStore[], otherLabel: string): [string, IProductStore[]][] => {
  const groups = new Map<string, IProductStore[]>();
  for (const s of stores) {
    const city = s.city ?? otherLabel;
    groups.set(city, [...(groups.get(city) ?? []), s]);
  }
  return [...groups.entries()].sort(([a, as], [b, bs]) => {
    if ((a === otherLabel) !== (b === otherLabel)) return a === otherLabel ? 1 : -1;
    return bs.length - as.length || a.localeCompare(b, 'mk');
  });
};
