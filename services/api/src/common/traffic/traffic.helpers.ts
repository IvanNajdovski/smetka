// Per-visitor limits and an hourly "who uses the API most" log for the
// public API (dist/public). Cloudflare's rate limit (deploy/README.md) stops
// floods; these slow down copying the catalogue one product at a time and
// record who does it.
//
// The visitor is `cf-connecting-ip`: Cloudflare sets it on every request
// (overwriting any the client sent) and Next.js's /api rewrite passes it on.
// A request without it is the site's own server (server-side rendering, the
// sitemap routes) calling the api container directly: never limited.
//
// Limits are per IP per minute. Mobile carriers share one IP among many
// customers (CGNAT), so they stay far above one person's browsing.

import { isBarcode } from '../search/barcode.helpers.js';

export interface ITrafficGroup {
  name: string;
  /** `q` is the request's search term, if any */
  test: (path: string, method: string, q?: unknown) => boolean;
  perMinute: number;
}

const path = (re: RegExp) => (p: string) => re.test(p);

// first match wins; the last group catches everything else. Login has its
// own limits (auth.constants.ts). Paged listings
// stay in `other`: the home page alone asks for ~20 (each hero chain's new
// products), and the whole catalogue is only ~290 pages of 60 anyway.
export const TRAFFIC_GROUPS: ITrafficGroup[] = [
  // a search for a whole barcode, on any route: the answer says which product
  // it is, so a list of barcodes would rebuild our matching. One scan is one.
  { name: 'barcode', test: (_p, _m, q) => isBarcode(q), perMinute: 20 },
  // one product's page, offers, stores, similar: what a catalogue copy loops
  // over. A product page makes ~2 of these from the browser.
  { name: 'product', test: path(/^\/landing\/products\/(?!rows$)[^/]+/), perMinute: 120 },
  // road routes and shopping plans: OSRM and heavy queries
  { name: 'shop', test: (p, m) => m === 'POST' && p.startsWith('/shop/'), perMinute: 60 },
  { name: 'other', test: () => true, perMinute: 600 },
];

// only the site's own server needs these; a visitor gets a 404
export const INTERNAL_ONLY = [/^\/landing\/sitemap$/];

export const clientIp = (headers: Record<string, string | string[] | undefined>): string | undefined => {
  const value = headers['cf-connecting-ip'];
  const ip = (Array.isArray(value) ? value[0] : value)?.trim();
  return ip || undefined;
};

export const pathOf = (url: string): string => {
  const raw = url.split(/[?#;]/)[0];
  let p = raw;
  try {
    // the router decodes too: /landing/site%6Dap is /landing/sitemap
    p = decodeURI(raw);
  } catch {
    // malformed: the router refuses it
  }
  return p.replace(/\/+$/, '') || '/';
};

export const groupOf = (p: string, method: string, q?: unknown, groups = TRAFFIC_GROUPS): ITrafficGroup =>
  groups.find((g) => g.test(p, method, q)) ?? groups[groups.length - 1];

interface IIpStats {
  requests: number;
  blocked: number;
  groups: Record<string, number>;
  userAgent: string;
}

export interface ITrafficDecision {
  allowed: boolean;
  group: string;
  retryAfterSeconds: number;
}

// fixed one-minute windows per IP and group, plus totals since the last report
export class TrafficCounter {
  private windowStart = 0;
  private window = new Map<string, number>();
  private stats = new Map<string, IIpStats>();

  constructor(
    private readonly groups = TRAFFIC_GROUPS,
    private readonly now: () => number = Date.now,
  ) {}

  hit(ip: string, p: string, method: string, userAgent = '', q?: unknown): ITrafficDecision {
    const t = this.now();
    const minute = Math.floor(t / 60_000) * 60_000;
    if (minute !== this.windowStart) {
      this.windowStart = minute;
      this.window.clear();
    }
    const group = groupOf(p, method, q, this.groups);
    const key = `${ip} ${group.name}`;
    const count = (this.window.get(key) ?? 0) + 1;
    this.window.set(key, count);

    const s = this.stats.get(ip) ?? { requests: 0, blocked: 0, groups: {}, userAgent };
    s.requests += 1;
    s.groups[group.name] = (s.groups[group.name] ?? 0) + 1;
    if (!s.userAgent && userAgent) s.userAgent = userAgent;
    const allowed = count <= group.perMinute;
    if (!allowed) s.blocked += 1;
    this.stats.set(ip, s);

    return { allowed, group: group.name, retryAfterSeconds: Math.ceil((minute + 60_000 - t) / 1000) };
  }

  // the busiest IPs since the last call, then starts counting again
  report(top = 10): { ips: number; requests: number; blocked: number; busiest: (IIpStats & { ip: string })[] } {
    const all = [...this.stats.entries()].map(([ip, s]) => ({ ip, ...s }));
    this.stats.clear();
    all.sort((a, b) => b.requests - a.requests);
    return {
      ips: all.length,
      requests: all.reduce((n, s) => n + s.requests, 0),
      blocked: all.reduce((n, s) => n + s.blocked, 0),
      busiest: all.slice(0, top),
    };
  }
}
