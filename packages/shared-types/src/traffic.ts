/** Admin > Traffic quick filters */
export enum TrafficFilterEnum {
  /** passed a daily limit on some day in the range */
  OverLimit = 'overLimit',
  Blocked = 'blocked',
  /** TRAFFIC_SHARED_BROWSERS or more browsers: probably many people on one IP */
  Shared = 'shared',
}

/** this many different browsers on one address in the range suggests a
 *  shared IP (a mobile carrier, an office), or a scraper changing its name */
export const TRAFFIC_SHARED_BROWSERS = 5;

export interface ITrafficBrowser {
  userAgent: string;
  requests: number;
}

/** one visitor of the public API, summed over the range */
export interface ITrafficVisitor {
  /** an IPv4 address or an IPv6 /64 */
  visitor: string;
  requests: number;
  /** answered "blocked" or "too many requests" */
  refused: number;
  /** products taken in listings, product page calls, price checks, barcode searches */
  listing: number;
  product: number;
  priceCheck: number;
  barcode: number;
  /** busiest first */
  browsers: ITrafficBrowser[];
  /** days in the range with any request, and those over a daily limit */
  days: number;
  daysOverLimit: number;
  lastSeen: string;
  /** a block covering this address, whole or one browser */
  isBlocked: boolean;
}

export interface ITrafficRoute {
  route: string;
  requests: number;
  refused: number;
}

export interface ITrafficBlock {
  id: string;
  visitor: string;
  /** only this browser on that address; null blocks everyone on it */
  userAgent: string | null;
  note: string | null;
  createdAt: string;
  /** null: until unblocked */
  expiresAt: string | null;
}
