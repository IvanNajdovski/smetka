// How much of the catalogue one visitor takes in a day, for the public API.
// The per-minute limits (traffic.helpers.ts) can't see a copy: the whole
// catalogue is ~270 listing pages of 60. So this counts products served,
// not requests. Per UTC day; a restart takes today's counts back from the
// database (traffic-store.ts).
//
// Routes are Fastify's own patterns, so an oddly encoded path still counts.

import { isBarcode } from '../search/barcode.helpers.js';

export type TDailyGroup = 'listing' | 'product' | 'price-check' | 'barcode';

/** per visitor per day. Mobile carriers share one IP among many customers,
 *  so check the hourly "today" log lines before lowering one or before
 *  setting TRAFFIC_DAILY_ENFORCE */
export const DAILY_LIMITS: Record<TDailyGroup, number> = {
  // products in listing pages: well under the ~16,000 in the catalogue; a
  // home page visit asks for ~250
  listing: 10_000,
  // product page calls (its facts, stores, similar options)
  product: 1_500,
  // products whose price history was asked for ("Is this a good price?")
  'price-check': 10_000,
  // whole barcodes looked up
  barcode: 200,
};

const LISTING_ROUTES = new Set([
  '/landing/products',
  '/landing/deals/page',
  '/landing/companies/:id/deals',
  '/landing/products/:id/similar',
]);
const DEFAULT_PAGE_SIZE = 24;
const MAX_PAGE_SIZE = 60;

const idCount = (ids: unknown): number | undefined => (typeof ids === 'string' && ids ? ids.split(',').length : undefined);

/** what a request takes: undefined when it isn't product data */
export const usageOf = (route: string | undefined, query: Record<string, unknown> = {}): { group: TDailyGroup; units: number } | undefined => {
  if (!route) return undefined;
  if (isBarcode(query.q)) return { group: 'barcode', units: 1 };
  if (LISTING_ROUTES.has(route)) {
    const asked = Number(query.pageSize ?? DEFAULT_PAGE_SIZE);
    const size = asked >= 1 ? Math.min(asked, MAX_PAGE_SIZE) : DEFAULT_PAGE_SIZE;
    return { group: 'listing', units: Math.min(size, idCount(query.ids) ?? size) };
  }
  if (route === '/landing/products/price-checks') return { group: 'price-check', units: idCount(query.ids) ?? 1 };
  if (route === '/landing/products/:id/price-check') return { group: 'price-check', units: 1 };
  if (route.startsWith('/landing/products/:id')) return { group: 'product', units: 1 };
  return undefined;
};

const ipv6Groups = (ip: string): string[] => {
  const [head, tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  if (tail === undefined) return left;
  const right = tail ? tail.split(':') : [];
  return [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
};

/** who a request counts for: an IPv4 address, or an IPv6 /64 (one home or
 *  phone has the whole /64 and can change address inside it at will) */
export const visitorOf = (ip: string): string => (ip.includes(':') ? `${ipv6Groups(ip).slice(0, 4).join(':')}::/64` : ip);

/** for a message that leaves the server: which network, not which visitor */
export const maskIp = (ip: string): string =>
  ip.includes(':') ? `${ipv6Groups(ip).slice(0, 2).join(':')}:…` : ip.replace(/\.\d+$/, '.x');

interface IUsage {
  used: number;
  userAgent: string;
}

export interface IDailyDecision {
  over: boolean;
  /** this request is the one that crossed the limit */
  crossed: boolean;
  used: number;
  limit: number;
  secondsLeft: number;
}

const DAY_MS = 24 * 60 * 60_000;

export class DailyUsage {
  private day = -1;
  private usage = new Map<TDailyGroup, Map<string, IUsage>>();

  constructor(
    private readonly limits = DAILY_LIMITS,
    private readonly now: () => number = Date.now,
  ) {}

  add(ip: string, group: TDailyGroup, units: number, userAgent = ''): IDailyDecision {
    const t = this.now();
    this.rollOver(t);
    const visitors = this.usage.get(group) ?? new Map<string, IUsage>();
    this.usage.set(group, visitors);
    const visitor = visitorOf(ip);
    const before = visitors.get(visitor)?.used ?? 0;
    const used = before + units;
    visitors.set(visitor, { used, userAgent });
    const limit = this.limits[group];
    return {
      over: used > limit,
      crossed: used > limit && before <= limit,
      used,
      limit,
      secondsLeft: Math.ceil(((this.day + 1) * DAY_MS - t) / 1000),
    };
  }

  /** what a visitor took today before this process started; added to
   *  anything counted since */
  seed(visitor: string, group: TDailyGroup, used: number): void {
    this.rollOver(this.now());
    const visitors = this.usage.get(group) ?? new Map<string, IUsage>();
    this.usage.set(group, visitors);
    const known = visitors.get(visitor);
    visitors.set(visitor, { used: (known?.used ?? 0) + used, userAgent: known?.userAgent ?? '' });
  }

  /** today so far, per group: how many visitors, what 95% and 99% of them
   *  stay under, and the heaviest. What the limits are set from */
  report(top = 5) {
    this.rollOver(this.now());
    return [...this.usage.entries()].map(([group, visitors]) => {
      const all = [...visitors.entries()].map(([visitor, u]) => ({ visitor, ...u })).sort((a, b) => a.used - b.used);
      const at = (share: number) => all[Math.min(all.length - 1, Math.ceil(all.length * share) - 1)].used;
      return { group, limit: this.limits[group], visitors: all.length, p95: at(0.95), p99: at(0.99), heaviest: all.slice(-top).reverse() };
    });
  }

  private rollOver(t: number) {
    const day = Math.floor(t / DAY_MS);
    if (day === this.day) return;
    this.day = day;
    this.usage.clear();
  }
}
