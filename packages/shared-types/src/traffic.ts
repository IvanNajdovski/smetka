/** Admin > Traffic quick filters */
export enum TrafficFilterEnum {
  /** has a TrafficReasonEnum and isn't blocked yet */
  Suspicious = 'suspicious',
  /** passed a daily limit on some day in the range */
  OverLimit = 'overLimit',
  Blocked = 'blocked',
  /** TRAFFIC_SHARED_BROWSERS or more browsers: probably many people on one IP */
  Shared = 'shared',
  /** from a hosting company's network, where real shoppers rarely come from */
  Hosting = 'hosting',
}

/** why a visitor looks like a copy being made rather than a shopper */
export enum TrafficReasonEnum {
  /** passed a daily limit */
  OverLimit = 'overLimit',
  /** kept calling after being refused */
  Refused = 'refused',
  /** a script, or a hosting company's address, taking much product data */
  Automated = 'automated',
  /** past half a daily limit from one or a few browsers */
  Heavy = 'heavy',
}

/** what a user agent says it is; easy to make up */
export enum TrafficClientEnum {
  App = 'app',
  Android = 'android',
  Iphone = 'iphone',
  Computer = 'computer',
  Crawler = 'crawler',
  Script = 'script',
  Unknown = 'unknown',
}

export enum TrafficNetworkKindEnum {
  /** an internet provider, mobile or home: one address can be many customers */
  Provider = 'provider',
  Hosting = 'hosting',
  /** iCloud Private Relay and similar: real people behind a shared address */
  Relay = 'relay',
  Other = 'other',
}

export interface ITrafficNetwork {
  /** AS number */
  asn: number;
  /** left out when the network isn't in our list */
  name?: string;
  kind: TrafficNetworkKindEnum;
}

/** this many different browsers on one address in the range suggests a
 *  shared IP (a mobile carrier, an office), or a scraper changing its name */
export const TRAFFIC_SHARED_BROWSERS = 5;

export interface ITrafficBrowser {
  userAgent: string;
  client: TrafficClientEnum;
  requests: number;
}

/** what one visitor took on one UTC day */
export interface ITrafficDay {
  /** yyyy-mm-dd */
  day: string;
  requests: number;
  refused: number;
  listing: number;
  product: number;
  priceCheck: number;
  barcode: number;
  /** percent of the daily limit it came closest to (over 100: passed it) */
  limitPercent: number;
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
  /** left out until Cloudflare sends it (deploy/README.md) */
  network?: ITrafficNetwork;
  /** busiest first */
  browsers: ITrafficBrowser[];
  /** days in the range with any request, and those over a daily limit */
  days: number;
  daysOverLimit: number;
  /** empty for an ordinary visitor; kept once blocked */
  reasons: TrafficReasonEnum[];
  /** percent of its requests from clients that look like scripts */
  scriptPercent: number;
  /** each day of the range with a request, newest first */
  daily: ITrafficDay[];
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
