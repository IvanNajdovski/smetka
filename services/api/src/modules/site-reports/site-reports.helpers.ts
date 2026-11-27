import { REPORT_WINDOW_MS, REPORTS_PER_WINDOW, REPORTS_SITE_PER_WINDOW } from './site-reports.constants.js';

/** Fixed-window counter in memory, per sender and for the whole site. Kept
 *  per process: a restart forgets it, which is fine for a soft limit. */
export class ReportRateLimiter {
  private readonly hits = new Map<string, { start: number; count: number }>();
  private site = { start: 0, count: 0 };

  constructor(
    private readonly perSender = REPORTS_PER_WINDOW,
    private readonly perSite = REPORTS_SITE_PER_WINDOW,
    private readonly windowMs = REPORT_WINDOW_MS,
  ) {}

  /** true when this sender may send one more now (and counts it) */
  allow(sender: string, now = Date.now()): boolean {
    if (now - this.site.start >= this.windowMs) this.site = { start: now, count: 0 };
    if (this.site.count >= this.perSite) return false;
    const entry = this.hits.get(sender);
    if (!entry || now - entry.start >= this.windowMs) {
      if (this.hits.size > 10_000) this.prune(now);
      this.hits.set(sender, { start: now, count: 1 });
    } else if (entry.count >= this.perSender) {
      return false;
    } else {
      entry.count += 1;
    }
    this.site.count += 1;
    return true;
  }

  private prune(now: number): void {
    for (const [key, entry] of this.hits) {
      if (now - entry.start >= this.windowMs) this.hits.delete(key);
    }
  }
}

/** the sender's address: the proxy's first x-forwarded-for hop, else the socket */
export const senderOf = (headers: Record<string, string | string[] | undefined>, ip: string): string => {
  const forwarded = headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
  return first || ip;
};
