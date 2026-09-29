/** recomputed after each receipt; drives notification timing. Primary key
 *  (userId, goldProductId) — keyed on the cross-chain gold product, not a
 *  per-chain silver row, since a user's own purchase history has to be
 *  chain-agnostic (the same real product bought at two different chains
 *  counts as the same product). */
export interface IUserProductStat {
  userId: string;
  goldProductId: string;
  purchaseCount: number;
  avgIntervalDays?: number;
  lastPurchasedAt?: string;
  avgPricePaid?: number;
  muted: boolean;
}

export interface INotificationLogEntry {
  id: string;
  userId: string;
  goldProductId: string;
  storeId: string;
  sentAt: string;
  actedOn?: boolean;
}
