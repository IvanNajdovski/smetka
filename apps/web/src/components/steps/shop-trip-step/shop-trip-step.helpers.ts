import type { IShoppingListItem } from '@/context/shopping-list/ShoppingList.context.types';
import type { IShopTripSummary } from '@/components/layouts/shop-plan-panel/shop-plan-panel.types';

export interface IShopTripGroup {
  /** a stop's store id, 'elsewhere' (no stop has it) or 'all' (no trip yet) */
  key: string;
  chain?: IShopTripSummary['chains'][number];
  items: IShoppingListItem[];
}

// to buy first, in the order added; ticked after
const order = (items: IShoppingListItem[]) =>
  [...items].sort((a, b) => Number(a.checked) - Number(b.checked) || a.addedAt - b.addedAt);

/** the products by the trip's stops, in visiting order, and what no stop has
 *  last; with no trip (no start picked yet), one group of everything */
export const groupByStop = (items: IShoppingListItem[], trip: IShopTripSummary | undefined): IShopTripGroup[] => {
  if (!trip || trip.chains.length === 0) return [{ key: 'all', items: order(items) }];
  const stopOf = new Map(trip.chains.flatMap((c) => c.productIds.map((id) => [id, c.storeId] as const)));
  const stops = trip.chains.map((chain) => ({
    key: chain.storeId,
    chain,
    items: order(items.filter((i) => stopOf.get(i.id) === chain.storeId)),
  }));
  const elsewhere = order(items.filter((i) => !stopOf.has(i.id)));
  return [...stops.filter((s) => s.items.length > 0), ...(elsewhere.length ? [{ key: 'elsewhere', items: elsewhere }] : [])];
};
