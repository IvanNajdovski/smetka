/** recomputed after each receipt; drives notification timing. Primary key (userId, productId). */
export interface IUserProductStat {
  userId: string;
  productId: string;
  purchaseCount: number;
  avgIntervalDays?: number;
  lastPurchasedAt?: string;
  avgPricePaid?: number;
  muted: boolean;
}

export interface INotificationLogEntry {
  id: string;
  userId: string;
  productId: string;
  storeId: string;
  sentAt: string;
  actedOn?: boolean;
}
